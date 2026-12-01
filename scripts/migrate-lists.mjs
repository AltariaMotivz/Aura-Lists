#!/usr/bin/env node
/**
 * One-time migration:
 * 1. Loops through every existing user in `users` and ensures they have the 3 starter
 *    lists ("Holiday", "Birthday", "Everyday") in `users/{uid}/lists`.
 * 2. Loops through every existing wish in `wishes` (and legacy `wishlists` if present)
 *    that does not yet have a `listIds` array, and sets `listIds: [holidayListId]`.
 *
 * Safe to re-run: existing starter lists and wishes that already have `listIds` are skipped.
 *
 * Usage:
 *   export GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
 *   npm run migrate:lists              # dry run, reports what would change
 *   npm run migrate:lists -- --apply   # writes changes to Firestore
 * Options: --project <id> (default: crystal-wishlist)
 */
import { pathToFileURL } from 'node:url';
import { STARTER_LISTS, findHolidayListId } from '../src/utils/lists.js';

const PAGE_SIZE = 300; // safely below Firestore's 500-write batch limit

/**
 * Plans which starter lists are missing for a user and resolves their Holiday list ID.
 */
export function planUserStarterLists(existingLists = [], now = new Date().toISOString()) {
  const existingIds = new Set(existingLists.map(l => l.id));
  const existingNames = new Set(existingLists.map(l => (l.name || '').trim().toLowerCase()));

  const toCreate = [];
  for (const starter of STARTER_LISTS) {
    if (existingIds.has(starter.id) || existingNames.has(starter.name.toLowerCase())) {
      continue;
    }
    toCreate.push({
      id: starter.id,
      name: starter.name,
      icon: starter.icon,
      createdAt: now,
      isDefault: true
    });
  }

  const combined = [...existingLists, ...toCreate];
  const holidayListId = findHolidayListId(combined) || 'holiday';
  return { toCreate, holidayListId };
}

/**
 * Plans the `listIds` update for a single wish doc, or returns null if already migrated.
 */
export function planWishListMigration(wishData = {}, holidayListId = 'holiday') {
  if (Array.isArray(wishData.listIds)) return null;
  if (!holidayListId) return null;
  return { listIds: [holidayListId] };
}

export async function runMigration(db, { apply = false, log = console.log, now = new Date().toISOString() } = {}) {
  const stats = {
    usersScanned: 0,
    usersUpdated: 0,
    listsCreated: 0,
    wishesScanned: 0,
    wishesUpdated: 0,
    wishesUnchanged: 0
  };

  const holidayIdByUser = new Map();

  // Step 1: Ensure every user has the 3 starter lists ("Holiday", "Birthday", "Everyday")
  let userCursor = null;
  for (;;) {
    let page = db.collection('users').orderBy('__name__').limit(PAGE_SIZE);
    if (userCursor) page = page.startAfter(userCursor);
    const snapshot = await page.get();
    if (snapshot.empty) break;

    let batch = db.batch();
    let writes = 0;

    const flushBatch = async () => {
      if (writes > 0 && apply) {
        await batch.commit();
        batch = db.batch();
        writes = 0;
      }
    };

    for (const userDoc of snapshot.docs) {
      stats.usersScanned++;
      const uid = userDoc.id;
      const listsSnap = await userDoc.ref.collection('lists').get();
      const existingLists = listsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      const { toCreate, holidayListId } = planUserStarterLists(existingLists, now);

      holidayIdByUser.set(uid, holidayListId);

      const needsSeedFlag = !userDoc.data()?.listsSeeded;
      if (toCreate.length > 0 || needsSeedFlag) {
        stats.usersUpdated++;
        stats.listsCreated += toCreate.length;
        log(
          `${apply ? 'seed' : 'would seed'} users/${uid}/lists (${toCreate.map(l => l.name).join(', ') || 'flag only'})`
        );
        if (apply) {
          if (writes + toCreate.length + 1 > 400) {
            await flushBatch();
          }
          for (const starter of toCreate) {
            batch.set(userDoc.ref.collection('lists').doc(starter.id), starter, { merge: true });
            writes++;
          }
          batch.set(userDoc.ref, { listsSeeded: true }, { merge: true });
          writes++;
        }
      }
    }

    await flushBatch();
    userCursor = snapshot.docs[snapshot.docs.length - 1];
    if (snapshot.size < PAGE_SIZE) break;
  }

  // Step 2: Migrate all existing wishes lacking `listIds` into their owner's Holiday list
  const wishCollections = ['wishes', 'wishlists'];
  for (const collectionName of wishCollections) {
    let wishCursor = null;
    for (;;) {
      let page = db.collection(collectionName).orderBy('__name__').limit(PAGE_SIZE);
      if (wishCursor) page = page.startAfter(wishCursor);
      let snapshot;
      try {
        snapshot = await page.get();
      } catch {
        break;
      }
      if (snapshot.empty) break;

      let batch = db.batch();
      let writes = 0;

      const flushBatch = async () => {
        if (writes > 0 && apply) {
          await batch.commit();
          batch = db.batch();
          writes = 0;
        }
      };

      for (const wishDoc of snapshot.docs) {
        stats.wishesScanned++;
        const data = wishDoc.data() || {};
        const ownerId = data.ownerId || data.userId;

        let holidayListId = ownerId ? holidayIdByUser.get(ownerId) : 'holiday';
        if (ownerId && !holidayListId) {
          // Wish belongs to a user without a doc in `users`: ensure starter lists exist for them too.
          const userRef = db.collection('users').doc(ownerId);
          const listsSnap = await userRef.collection('lists').get();
          const existingLists = listsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
          const plan = planUserStarterLists(existingLists, now);
          holidayListId = plan.holidayListId;
          holidayIdByUser.set(ownerId, holidayListId);

          if (plan.toCreate.length > 0) {
            stats.listsCreated += plan.toCreate.length;
            log(`${apply ? 'seed' : 'would seed'} orphan owner users/${ownerId}/lists`);
            if (apply) {
              if (writes + plan.toCreate.length > 400) await flushBatch();
              for (const starter of plan.toCreate) {
                batch.set(userRef.collection('lists').doc(starter.id), starter, { merge: true });
                writes++;
              }
            }
          }
        }

        const update = planWishListMigration(data, holidayListId || 'holiday');
        if (!update) {
          stats.wishesUnchanged++;
          continue;
        }

        stats.wishesUpdated++;
        log(`${apply ? 'update' : 'would update'} ${collectionName}/${wishDoc.id} -> listIds: ${JSON.stringify(update.listIds)}`);
        if (apply) {
          if (writes + 1 > 400) await flushBatch();
          batch.update(wishDoc.ref, update);
          writes++;
        }
      }

      await flushBatch();
      wishCursor = snapshot.docs[snapshot.docs.length - 1];
      if (snapshot.size < PAGE_SIZE) break;
    }
  }

  log(`${apply ? 'Done' : 'Dry run complete'}: ${JSON.stringify(stats)}`);
  if (!apply && (stats.listsCreated || stats.wishesUpdated)) {
    log('Re-run with --apply to write these changes.');
  }
  return stats;
}

async function main(argv) {
  const apply = argv.includes('--apply');
  const projectFlag = argv.indexOf('--project');
  const projectId = projectFlag >= 0 ? argv[projectFlag + 1] : process.env.GCLOUD_PROJECT || 'crystal-wishlist';
  const { initializeApp, applicationDefault } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  initializeApp({ credential: applicationDefault(), projectId });
  console.log(`Project: ${projectId} | mode: ${apply ? 'APPLY' : 'dry run'}`);
  await runMigration(getFirestore(), { apply });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
