#!/usr/bin/env node
/**
 * One-time migration: populate hashed `phoneLookup/{sha256}` documents for existing users
 * and remove legacy plaintext `phoneNumber` fields from public `users/{uid}` documents.
 *
 * Safe to re-run. Respects users who have already set `discoverableByPhone: false`.
 *
 * Usage:
 *   export GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
 *   npm run migrate:phone              # dry run, reports what would change
 *   npm run migrate:phone -- --apply   # writes changes
 * Options: --project <id> (default: crystal-wishlist)
 */
import { pathToFileURL } from 'node:url';
import { hashPhoneNumber, normalizePhoneNumber } from '../src/utils/phone.js';

const PAGE_SIZE = 200; // Up to 2 writes per user -> max 400 ops per batch (< 500 Firestore limit)

async function loadAuthPhones(auth) {
  const phoneByUid = new Map();
  if (!auth?.listUsers) return phoneByUid;
  let nextPageToken;
  do {
    const page = await auth.listUsers(1000, nextPageToken);
    for (const user of page.users) {
      if (user.phoneNumber) {
        const normalized = normalizePhoneNumber(user.phoneNumber);
        if (normalized) phoneByUid.set(user.uid, normalized);
      }
    }
    nextPageToken = page.pageToken;
  } while (nextPageToken);
  return phoneByUid;
}

export async function runPhoneMigration(
  db,
  { auth = null, apply = false, deleteFieldValue = null, log = console.log } = {}
) {
  const stats = {
    scanned: 0,
    lookupsWritten: 0,
    optedOutSkipped: 0,
    phonesScrubbed: 0,
    missingPhone: 0
  };

  const authPhones = await loadAuthPhones(auth);
  const now = new Date().toISOString();
  let cursor = null;

  for (;;) {
    let page = db.collection('users').orderBy('__name__').limit(PAGE_SIZE);
    if (cursor) page = page.startAfter(cursor);
    const snapshot = await page.get();
    if (snapshot.empty) break;

    const batch = db.batch();
    let writes = 0;

    for (const userDoc of snapshot.docs) {
      stats.scanned++;
      const data = userDoc.data() || {};
      const discoverable = data.discoverableByPhone !== false;
      const phone = authPhones.get(userDoc.id) || normalizePhoneNumber(data.phoneNumber);

      if (!phone) {
        stats.missingPhone++;
      } else if (!discoverable) {
        stats.optedOutSkipped++;
      } else {
        const hash = await hashPhoneNumber(phone);
        if (hash) {
          stats.lookupsWritten++;
          log(`${apply ? 'upsert' : 'would upsert'} phoneLookup/${hash.slice(0, 12)}… -> users/${userDoc.id}`);
          if (apply) {
            batch.set(db.collection('phoneLookup').doc(hash), {
              uid: userDoc.id,
              updatedAt: now
            });
            writes++;
          }
        }
      }

      const userUpdate = {};
      if (data.discoverableByPhone === undefined) {
        userUpdate.discoverableByPhone = true;
      }
      if (Object.prototype.hasOwnProperty.call(data, 'phoneNumber')) {
        stats.phonesScrubbed++;
        userUpdate.phoneNumber = deleteFieldValue;
      }

      if (Object.keys(userUpdate).length > 0) {
        log(`${apply ? 'update' : 'would update'} users/${userDoc.id} (${Object.keys(userUpdate).join(', ')})`);
        if (apply) {
          batch.update(userDoc.ref, userUpdate);
          writes++;
        }
      }
    }

    if (writes) await batch.commit();
    cursor = snapshot.docs[snapshot.docs.length - 1];
    if (snapshot.size < PAGE_SIZE) break;
  }

  log(`${apply ? 'Done' : 'Dry run complete'}: ${JSON.stringify(stats)}`);
  if (!apply && (stats.lookupsWritten || stats.phonesScrubbed)) {
    log('Re-run with --apply to write these changes.');
  }
  return stats;
}

async function main(argv) {
  const apply = argv.includes('--apply');
  const projectFlag = argv.indexOf('--project');
  const projectId = projectFlag >= 0 ? argv[projectFlag + 1] : process.env.GCLOUD_PROJECT || 'crystal-wishlist';

  const { initializeApp, applicationDefault } = await import('firebase-admin/app');
  const { getAuth } = await import('firebase-admin/auth');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');

  initializeApp({ credential: applicationDefault(), projectId });
  console.log(`Project: ${projectId} | mode: ${apply ? 'APPLY' : 'dry run'}`);
  await runPhoneMigration(getFirestore(), {
    auth: getAuth(),
    apply,
    deleteFieldValue: FieldValue.delete()
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
