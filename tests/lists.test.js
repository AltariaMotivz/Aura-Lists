import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_LISTS_ID,
  STARTER_LISTS,
  sortUserLists,
  getEffectiveListIds,
  resolveWishLists,
  formatActivityListBadge,
  wishMatchesList,
  getDefaultSelectedListIds,
  computeMoveListIds,
  computeCopyListIds,
  computeListIdsAfterListDelete
} from '../src/utils/lists.js';
import { planUserStarterLists, planWishListMigration, runMigration } from '../scripts/migrate-lists.mjs';

const SAMPLE_LISTS = [
  ...STARTER_LISTS,
  { id: 'cozy', name: 'Cozy Home', icon: '🏡', isDefault: false, createdAt: '2026-01-05T00:00:00.000Z' }
];

test('legacy wishes without listIds fall back to the user Holiday list', () => {
  const legacyWish = { id: 'w1', name: 'Espresso Machine', theme: 'Birthday' };
  assert.deepEqual(getEffectiveListIds(legacyWish, SAMPLE_LISTS), ['holiday']);
  assert.equal(wishMatchesList(legacyWish, 'holiday', SAMPLE_LISTS), true);
  assert.equal(wishMatchesList(legacyWish, 'birthday', SAMPLE_LISTS), false);
  assert.equal(wishMatchesList(legacyWish, ALL_LISTS_ID, SAMPLE_LISTS), true);
});

test('wishes with explicit empty listIds stay in All Wishes and do not jump back into Holiday', () => {
  const uncategorized = { id: 'w2', name: 'Mystery Box', listIds: [] };
  assert.deepEqual(getEffectiveListIds(uncategorized, SAMPLE_LISTS), []);
  assert.equal(wishMatchesList(uncategorized, 'holiday', SAMPLE_LISTS), false);
  assert.equal(wishMatchesList(uncategorized, ALL_LISTS_ID, SAMPLE_LISTS), true);
});

test('multi-list wishes appear in every list they belong to and resolve badges cleanly', () => {
  const wish = { id: 'w3', name: 'Headphones', listIds: ['holiday', 'cozy', 'deleted-id'] };
  assert.equal(wishMatchesList(wish, 'holiday', SAMPLE_LISTS), true);
  assert.equal(wishMatchesList(wish, 'cozy', SAMPLE_LISTS), true);
  assert.equal(wishMatchesList(wish, 'birthday', SAMPLE_LISTS), false);
  assert.deepEqual(resolveWishLists(wish, SAMPLE_LISTS).map(l => l.id), ['holiday', 'cozy']);
});

test('smart default pre-selects active list when viewing a list, or Everyday on All Wishes', () => {
  assert.deepEqual(getDefaultSelectedListIds('birthday', SAMPLE_LISTS), ['birthday']);
  assert.deepEqual(getDefaultSelectedListIds('cozy', SAMPLE_LISTS), ['cozy']);
  assert.deepEqual(getDefaultSelectedListIds(ALL_LISTS_ID, SAMPLE_LISTS), ['everyday']);
  assert.deepEqual(getDefaultSelectedListIds('nonexistent', SAMPLE_LISTS), ['everyday']);
});

test('move replaces only the currently viewed list ID when viewing a specific list, or all IDs on All Wishes', () => {
  const multiWish = { id: 'w4', listIds: ['holiday', 'cozy'] };
  // Viewing Holiday -> Move to Birthday: replaces Holiday with Birthday, preserves Cozy Home
  assert.deepEqual(computeMoveListIds(multiWish, 'holiday', 'birthday', SAMPLE_LISTS), ['cozy', 'birthday']);
  // Viewing All Wishes -> Move to Birthday: sets listIds to [Birthday]
  assert.deepEqual(computeMoveListIds(multiWish, ALL_LISTS_ID, 'birthday', SAMPLE_LISTS), ['birthday']);
  // Legacy wish viewed on Holiday -> Move to Everyday
  const legacyWish = { id: 'w5' };
  assert.deepEqual(computeMoveListIds(legacyWish, 'holiday', 'everyday', SAMPLE_LISTS), ['everyday']);
});

test('copy adds one or more additional lists without duplicates', () => {
  const wish = { id: 'w6', listIds: ['holiday'] };
  assert.deepEqual(computeCopyListIds(wish, ['birthday', 'everyday', 'holiday'], SAMPLE_LISTS), [
    'holiday',
    'birthday',
    'everyday'
  ]);
});

test('deleting a list only removes its ID from referencing wishes and never deletes wishes', () => {
  const multi = { id: 'w7', listIds: ['birthday', 'cozy'] };
  const single = { id: 'w8', listIds: ['cozy'] };
  const unrelated = { id: 'w9', listIds: ['everyday'] };
  const legacy = { id: 'w10' };

  assert.deepEqual(computeListIdsAfterListDelete(multi, 'cozy', SAMPLE_LISTS), ['birthday']);
  assert.deepEqual(computeListIdsAfterListDelete(single, 'cozy', SAMPLE_LISTS), []);
  assert.equal(computeListIdsAfterListDelete(unrelated, 'cozy', SAMPLE_LISTS), null);
  assert.deepEqual(computeListIdsAfterListDelete(legacy, 'holiday', SAMPLE_LISTS), []);
  assert.equal(computeListIdsAfterListDelete(legacy, 'cozy', SAMPLE_LISTS), null);
});

test('sortUserLists puts starter lists first in canonical order, then custom lists by createdAt', () => {
  const shuffled = [
    { id: 'c2', name: 'Travel', createdAt: '2026-02-01T00:00:00.000Z' },
    { id: 'everyday', name: 'Everyday', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'c1', name: 'Home', createdAt: '2026-01-10T00:00:00.000Z' },
    { id: 'holiday', name: 'Holiday', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'birthday', name: 'Birthday', createdAt: '2026-01-01T00:00:00.000Z' }
  ];
  assert.deepEqual(sortUserLists(shuffled).map(l => l.id), ['holiday', 'birthday', 'everyday', 'c1', 'c2']);
});

test('migration dry run writes nothing; apply seeds starter lists and assigns legacy wishes to Holiday', async () => {
  // Minimal in-memory Firestore mock matching Admin SDK surface used by scripts/migrate-lists.mjs
  const usersStore = new Map([
    ['u1', { displayName: 'Alice' }],
    ['u2', { displayName: 'Bob', listsSeeded: true }]
  ]);
  const userListsStore = new Map([
    ['u1', new Map()],
    ['u2', new Map([
      ['custom-hol', { id: 'custom-hol', name: 'Holiday', icon: '🎄', isDefault: true }],
      ['birthday', { id: 'birthday', name: 'Birthday', icon: '🎂', isDefault: true }],
      ['everyday', { id: 'everyday', name: 'Everyday', icon: '✨', isDefault: true }]
    ])]
  ]);
  const wishesStore = new Map([
    ['w1', { ownerId: 'u1', name: 'Scarf' }], // legacy -> needs ['holiday']
    ['w2', { ownerId: 'u2', name: 'Book' }], // legacy -> needs ['custom-hol']
    ['w3', { ownerId: 'u1', name: 'Mug', listIds: ['everyday'] }] // already migrated -> skip
  ]);

  const makeListCollection = (uid) => {
    if (!userListsStore.has(uid)) userListsStore.set(uid, new Map());
    const map = userListsStore.get(uid);
    return {
      async get() {
        const docs = [...map.entries()].map(([id, data]) => ({ id, data: () => ({ ...data }) }));
        return { empty: docs.length === 0, size: docs.length, docs };
      },
      doc(id) {
        return { __kind: 'list', uid, id };
      }
    };
  };

  const makeCollection = (name, store) => ({
    orderBy() {
      let limitN = 300;
      let afterId = null;
      return {
        limit(n) { limitN = n; return this; },
        startAfter(docSnap) { afterId = docSnap.id; return this; },
        async get() {
          const sorted = [...store.entries()].sort((a, b) => a[0].localeCompare(b[0]));
          const filtered = afterId ? sorted.filter(([id]) => id > afterId) : sorted;
          const sliced = filtered.slice(0, limitN);
          const docs = sliced.map(([id, data]) => ({
            id,
            data: () => ({ ...data }),
            ref: {
              __kind: name,
              id,
              collection: (sub) => (sub === 'lists' ? makeListCollection(id) : null)
            }
          }));
          return { empty: docs.length === 0, size: docs.length, docs };
        }
      };
    },
    doc(id) {
      return {
        __kind: name,
        id,
        collection: (sub) => (sub === 'lists' ? makeListCollection(id) : null)
      };
    }
  });

  const fakeDb = {
    collection(name) {
      if (name === 'users') return makeCollection('users', usersStore);
      if (name === 'wishes') return makeCollection('wishes', wishesStore);
      if (name === 'wishlists') return makeCollection('wishlists', new Map());
      throw new Error(`Unexpected collection ${name}`);
    },
    batch() {
      const ops = [];
      return {
        set(ref, data, opts) { ops.push({ type: 'set', ref, data, opts }); },
        update(ref, data) { ops.push({ type: 'update', ref, data }); },
        async commit() {
          for (const op of ops) {
            if (op.ref.__kind === 'list') {
              const map = userListsStore.get(op.ref.uid);
              map.set(op.ref.id, { ...(map.get(op.ref.id) || {}), ...op.data });
            } else if (op.ref.__kind === 'users') {
              usersStore.set(op.ref.id, { ...(usersStore.get(op.ref.id) || {}), ...op.data });
            } else if (op.ref.__kind === 'wishes') {
              wishesStore.set(op.ref.id, { ...(wishesStore.get(op.ref.id) || {}), ...op.data });
            }
          }
        }
      };
    }
  };

  // Dry run
  const dry = await runMigration(fakeDb, { apply: false, log: () => {} });
  assert.equal(dry.usersScanned, 2);
  assert.equal(dry.listsCreated, 3);
  assert.equal(dry.wishesUpdated, 2);
  assert.equal(dry.wishesUnchanged, 1);
  assert.equal(userListsStore.get('u1').size, 0, 'dry run must not write lists');
  assert.equal(wishesStore.get('w1').listIds, undefined, 'dry run must not update wishes');

  // Apply
  const applied = await runMigration(fakeDb, { apply: true, log: () => {} });
  assert.equal(applied.listsCreated, 3);
  assert.equal(applied.wishesUpdated, 2);
  assert.deepEqual([...userListsStore.get('u1').keys()].sort(), ['birthday', 'everyday', 'holiday']);
  assert.equal(usersStore.get('u1').listsSeeded, true);
  assert.deepEqual(wishesStore.get('w1').listIds, ['holiday']);
  assert.deepEqual(wishesStore.get('w2').listIds, ['custom-hol']);
  assert.deepEqual(wishesStore.get('w3').listIds, ['everyday']);

  // Second run is a no-op (idempotent)
  const second = await runMigration(fakeDb, { apply: true, log: () => {} });
  assert.equal(second.listsCreated, 0);
  assert.equal(second.wishesUpdated, 0);
  assert.equal(second.wishesUnchanged, 3);

  // Unit check of planning helpers
  assert.equal(planWishListMigration({ listIds: [] }, 'holiday'), null);
  assert.equal(planUserStarterLists(STARTER_LISTS).toCreate.length, 0);
});

test('formatActivityListBadge displays single or multiple list names and falls back to Holiday for legacy wishes', () => {
  // Legacy wish without listIds -> Holiday
  assert.equal(formatActivityListBadge({ id: 'legacy-1', name: 'Candle', tags: ['Tech'] }, SAMPLE_LISTS), 'Holiday');
  assert.equal(formatActivityListBadge({ id: 'legacy-2', name: 'Candle' }, []), 'Holiday');

  // Single list
  assert.equal(formatActivityListBadge({ id: 'w1', listIds: ['holiday'] }, SAMPLE_LISTS), 'Holiday');

  // Multiple lists joined with ·
  assert.equal(
    formatActivityListBadge({ id: 'w2', listIds: ['holiday', 'birthday'] }, SAMPLE_LISTS),
    'Holiday · Birthday'
  );
  assert.equal(
    formatActivityListBadge({ id: 'w3', listIds: ['holiday', 'cozy'] }, SAMPLE_LISTS),
    'Holiday · Cozy Home'
  );

  // Explicit empty listIds -> empty string (no false Holiday tag)
  assert.equal(formatActivityListBadge({ id: 'w4', listIds: [] }, SAMPLE_LISTS), '');
});
