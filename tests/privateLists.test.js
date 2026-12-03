import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_LISTS_ID,
  STARTER_LISTS,
  isPrivateWish,
  shouldWishBePrivate,
  normalizeSharedWith,
  computeNewlyInvitedUids,
  computeWishSharedWith,
  buildWishListFields,
  formatActivityListBadge,
  getDefaultSelectedListIds,
  stripWishMeta,
  privateWishesCollectionPath
} from '../src/utils/lists.js';
import { subscribeWishSources } from '../src/utils/wishSubscriptions.js';

const LISTS_WITH_PRIVATE = [
  ...STARTER_LISTS,
  { id: 'secret-1', name: 'Secret Ideas', icon: '🤫', isDefault: false, isPrivate: true, sharedWith: ['f1', 'f2'], createdAt: '2026-02-01T00:00:00.000Z' },
  { id: 'secret-2', name: 'Self Care Vault', icon: '🌿', isDefault: false, isPrivate: true, sharedWith: ['f2', 'f3'], createdAt: '2026-02-02T00:00:00.000Z' }
];

test('shouldWishBePrivate returns true only when all resolved lists are private', () => {
  assert.equal(shouldWishBePrivate(['secret-1'], LISTS_WITH_PRIVATE), true);
  assert.equal(shouldWishBePrivate(['secret-1', 'secret-2'], LISTS_WITH_PRIVATE), true);
  assert.equal(shouldWishBePrivate(['secret-1', 'birthday'], LISTS_WITH_PRIVATE), false);
  assert.equal(shouldWishBePrivate(['holiday'], LISTS_WITH_PRIVATE), false);
});

test('shouldWishBePrivate preserves privacy if all lists are removed from a previously private wish', () => {
  assert.equal(shouldWishBePrivate([], LISTS_WITH_PRIVATE, { wasPrivate: true }), true);
  assert.equal(shouldWishBePrivate([], LISTS_WITH_PRIVATE, { wasPrivate: false }), false);
});

test('buildWishListFields hides private list names from theme and tags on public wishes', () => {
  const mixed = buildWishListFields(['secret-1', 'birthday'], LISTS_WITH_PRIVATE);
  assert.equal(mixed.isPrivate, false);
  assert.deepEqual(mixed.listIds, ['secret-1', 'birthday']);
  assert.equal(mixed.theme, 'Birthday');
  assert.deepEqual(mixed.tags, ['Birthday']);

  const privateOnly = buildWishListFields(['secret-1'], LISTS_WITH_PRIVATE);
  assert.equal(privateOnly.isPrivate, true);
  assert.equal(privateOnly.theme, 'Secret Ideas');
  assert.deepEqual(privateOnly.tags, ['Secret Ideas']);
});

test('formatActivityListBadge never exposes private list names', () => {
  const mixedWish = { id: 'w1', listIds: ['secret-1', 'birthday'], tags: ['Birthday'] };
  assert.equal(formatActivityListBadge(mixedWish, LISTS_WITH_PRIVATE), 'Birthday');

  const privateWish = { id: 'w2', listIds: ['secret-1'], tags: [] };
  assert.equal(formatActivityListBadge(privateWish, LISTS_WITH_PRIVATE), '');
});

test('isPrivateWish identifies private wishes by flag or collection path', () => {
  assert.equal(isPrivateWish({ id: 'w1', isPrivate: true }), true);
  assert.equal(isPrivateWish({ id: 'w2', collectionName: privateWishesCollectionPath('u1') }), true);
  assert.equal(isPrivateWish({ id: 'w3', collectionName: 'wishes', isPrivate: false }), false);
  assert.equal(isPrivateWish(null), false);
});

test('getDefaultSelectedListIds pre-selects active private list when viewing it, but defaults to a public list on All Wishes', () => {
  assert.deepEqual(getDefaultSelectedListIds('secret-1', LISTS_WITH_PRIVATE), ['secret-1']);
  assert.deepEqual(getDefaultSelectedListIds(ALL_LISTS_ID, LISTS_WITH_PRIVATE), ['everyday']);

  const privateFirstLists = [
    { id: 'secret-1', name: 'Secret', isPrivate: true },
    { id: 'custom-pub', name: 'Travel', isPrivate: false }
  ];
  assert.deepEqual(getDefaultSelectedListIds(ALL_LISTS_ID, privateFirstLists), ['custom-pub']);
});

test('stripWishMeta strips transient id and collectionName before migrating wish docs', () => {
  const cleaned = stripWishMeta({
    id: 'w1',
    collectionName: 'users/u1/privateWishes',
    ownerId: 'u1',
    name: 'Journal',
    priority: 1
  });
  assert.deepEqual(cleaned, { ownerId: 'u1', name: 'Journal', priority: 1 });
});

test('subscribeWishSources subscribes to privateWishes only for single-owner private mode', () => {
  const ownerCalls = [];
  const stopOwner = subscribeWishSources(
    ['u1'],
    (collection, ids, next) => {
      ownerCalls.push({ collection, ids });
      next(collection === 'privateWishes'
        ? [{ id: 'p1', name: 'Secret', createdAt: '2026-02-01T00:00:00.000Z', isPrivate: true }]
        : []);
      return () => {};
    },
    () => {},
    { includePrivate: true }
  );
  stopOwner();
  assert.deepEqual(ownerCalls.map(c => c.collection), ['wishes', 'wishlist', 'privateWishes']);

  const friendCalls = [];
  const stopFriend = subscribeWishSources(
    ['u2'],
    (collection, ids, next) => {
      friendCalls.push({ collection, ids });
      next([]);
      return () => {};
    },
    () => {}
  );
  stopFriend();
  assert.deepEqual(friendCalls.map(c => c.collection), ['wishes', 'wishlist']);

  const feedCalls = [];
  const stopFeed = subscribeWishSources(
    ['u1', 'u2'],
    (collection, ids, next) => {
      feedCalls.push({ collection, ids });
      next([]);
      return () => {};
    },
    () => {},
    { includePrivate: true }
  );
  stopFeed();
  assert.deepEqual(feedCalls.map(c => c.collection), ['wishes', 'wishlist']);
});

test('normalizeSharedWith deduplicates, strips owner UID, and sorts', () => {
  assert.deepEqual(normalizeSharedWith(['u2', 'u1', '', 'u2', 'owner'], 'owner'), ['u1', 'u2']);
  assert.deepEqual(normalizeSharedWith(null, 'owner'), []);
});

test('computeNewlyInvitedUids returns only newly added recipients', () => {
  assert.deepEqual(computeNewlyInvitedUids(['u1', 'u2'], ['u2', 'u3', 'u4'], 'owner'), ['u3', 'u4']);
  assert.deepEqual(computeNewlyInvitedUids(['u1', 'u2'], ['u1'], 'owner'), []);
  assert.deepEqual(computeNewlyInvitedUids([], ['u1', 'owner'], 'owner'), ['u1']);
});

test('computeWishSharedWith and buildWishListFields sync sharedWith union for private wishes only', () => {
  assert.deepEqual(computeWishSharedWith(['secret-1', 'secret-2'], LISTS_WITH_PRIVATE), ['f1', 'f2', 'f3']);

  const privateWishFields = buildWishListFields(['secret-1', 'secret-2'], LISTS_WITH_PRIVATE);
  assert.equal(privateWishFields.isPrivate, true);
  assert.deepEqual(privateWishFields.sharedWith, ['f1', 'f2', 'f3']);

  const mixedWishFields = buildWishListFields(['secret-1', 'birthday'], LISTS_WITH_PRIVATE);
  assert.equal(mixedWishFields.isPrivate, false);
  assert.deepEqual(mixedWishFields.sharedWith, []);

  const orphanedPrivateFields = buildWishListFields([], LISTS_WITH_PRIVATE, { wasPrivate: true });
  assert.equal(orphanedPrivateFields.isPrivate, true);
  assert.deepEqual(orphanedPrivateFields.sharedWith, []);
});

test('formatActivityListBadge resolves shared private list names only when allowPrivate is true', () => {
  const privateWish = { id: 'w-priv', listIds: ['secret-1'], tags: ['Secret Ideas'] };
  assert.equal(formatActivityListBadge(privateWish, LISTS_WITH_PRIVATE), '');
  assert.equal(formatActivityListBadge(privateWish, LISTS_WITH_PRIVATE, { allowPrivate: true }), 'Secret Ideas');
});

test('subscribeWishSources subscribes to sharedPrivateWishes per friend and ignores permission-denied gracefully', () => {
  const calls = [];
  let latestState = null;
  const stop = subscribeWishSources(
    ['f1', 'f2'],
    (collection, ids, next, fail) => {
      calls.push({ collection, ids });
      if (collection === 'sharedPrivateWishes' && ids[0] === 'f2') {
        fail({ code: 'permission-denied' });
      } else if (collection === 'sharedPrivateWishes' && ids[0] === 'f1') {
        next([{ id: 'sp1', name: 'Secret Gift', createdAt: '2026-03-01T00:00:00.000Z', isPrivate: true }]);
      } else {
        next([]);
      }
      return () => {};
    },
    (state) => { latestState = state; },
    { includeSharedPrivate: true }
  );
  stop();

  const sharedCalls = calls.filter(c => c.collection === 'sharedPrivateWishes');
  assert.deepEqual(sharedCalls.map(c => c.ids), [['f1'], ['f2']]);
  assert.equal(latestState.error, false);
  assert.equal(latestState.items.length, 1);
  assert.equal(latestState.items[0].id, 'sp1');
});
