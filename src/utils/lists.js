export const ALL_LISTS_ID = 'all';

export const STARTER_LISTS = [
  { id: 'holiday', name: 'Holiday', icon: '🎄', isDefault: true, isPrivate: false, order: 0 },
  { id: 'birthday', name: 'Birthday', icon: '🎂', isDefault: true, isPrivate: false, order: 1 },
  { id: 'everyday', name: 'Everyday', icon: '✨', isDefault: true, isPrivate: false, order: 2 }
];

export const LIST_ICON_PRESETS = [
  '✨', '🎁', '🎄', '🎂', '💖', '🏡', '✈️', '📚', '💻', '👗', '🌿', '💍', '🎵', '🛍️'
];

const STARTER_ORDER = new Map(STARTER_LISTS.map(list => [list.id, list.order]));

export const privateListsCollectionPath = (uid) => `users/${uid}/privateLists`;
export const privateWishesCollectionPath = (uid) => `users/${uid}/privateWishes`;

/**
 * Normalizes a list of invited user UIDs: deduplicates, strips empty entries,
 * removes the owner's own UID, and sorts for stable comparisons.
 */
export function normalizeSharedWith(sharedWith = [], ownerUid = null) {
  if (!Array.isArray(sharedWith)) return [];
  return [...new Set(
    sharedWith
      .map(id => String(id || '').trim())
      .filter(id => Boolean(id) && id !== ownerUid)
  )].sort();
}

/**
 * Computes which UIDs were newly added to `sharedWith` (for sending invite notifications).
 */
export function computeNewlyInvitedUids(prevSharedWith = [], nextSharedWith = [], ownerUid = null) {
  const prevSet = new Set(normalizeSharedWith(prevSharedWith, ownerUid));
  return normalizeSharedWith(nextSharedWith, ownerUid).filter(uid => !prevSet.has(uid));
}

/**
 * Computes the effective `sharedWith` array for a private wish by taking the union
 * of `sharedWith` across all matched private lists it belongs to.
 */
export function computeWishSharedWith(listIds = [], lists = [], ownerUid = null) {
  const deduped = [...new Set((Array.isArray(listIds) ? listIds : []).filter(Boolean))];
  const byId = new Map(lists.map(list => [list.id, list]));
  const invited = [];
  for (const id of deduped) {
    const list = byId.get(id);
    if (list?.isPrivate && Array.isArray(list.sharedWith)) {
      invited.push(...list.sharedWith);
    }
  }
  return normalizeSharedWith(invited, ownerUid);
}

/**
 * Returns true if a wish currently lives in the owner-only privateWishes collection
 * or is flagged as private.
 */
export function isPrivateWish(wish) {
  if (!wish) return false;
  if (wish.isPrivate === true) return true;
  return typeof wish.collectionName === 'string' && wish.collectionName.endsWith('/privateWishes');
}

/**
 * Determines whether a wish assigned to `listIds` should be stored privately.
 * - If every resolved list is private (and at least one list matches), it is private.
 * - If any assigned list is public, the wish is visible on that public list (not private).
 * - If no lists remain (e.g. after deleting a list), preserve `wasPrivate` so deleting
 *   a private list never accidentally exposes private wishes publicly.
 */
export function shouldWishBePrivate(listIds = [], lists = [], { wasPrivate = false } = {}) {
  const deduped = [...new Set((Array.isArray(listIds) ? listIds : []).filter(Boolean))];
  const byId = new Map(lists.map(list => [list.id, list]));
  const matched = deduped.map(id => byId.get(id)).filter(Boolean);
  if (matched.length === 0) return Boolean(wasPrivate);
  return matched.every(list => Boolean(list.isPrivate));
}

/**
 * Sorts a user's lists: starter lists in canonical order first,
 * followed by custom lists in chronological creation order.
 */
export function sortUserLists(lists = []) {
  return [...lists].sort((a, b) => {
    const orderA = STARTER_ORDER.has(a?.id) ? STARTER_ORDER.get(a.id) : 100;
    const orderB = STARTER_ORDER.has(b?.id) ? STARTER_ORDER.get(b.id) : 100;
    if (orderA !== orderB) return orderA - orderB;
    const timeA = new Date(a?.createdAt || 0).getTime();
    const timeB = new Date(b?.createdAt || 0).getTime();
    if (timeA !== timeB) return timeA - timeB;
    return (a?.name || '').localeCompare(b?.name || '');
  });
}

/**
 * Finds the user's Holiday list ID (by canonical ID or case-insensitive name).
 */
export function findHolidayListId(lists = []) {
  const byId = lists.find(list => list.id === 'holiday');
  if (byId) return byId.id;
  const byName = lists.find(list => (list.name || '').trim().toLowerCase() === 'holiday');
  return byName ? byName.id : null;
}

/**
 * Finds the user's Everyday list ID (by canonical ID or case-insensitive name).
 */
export function findEverydayListId(lists = []) {
  const byId = lists.find(list => list.id === 'everyday');
  if (byId) return byId.id;
  const byName = lists.find(list => (list.name || '').trim().toLowerCase() === 'everyday');
  return byName ? byName.id : null;
}

/**
 * Returns the effective list IDs for a wish.
 * Legacy fallback: if `wish.listIds` is missing (not an array), treat it as
 * belonging to the user's "Holiday" list so no existing wish ever disappears.
 * If `wish.listIds` is explicitly an array (even `[]`), respect it verbatim.
 */
export function getEffectiveListIds(wish, lists = []) {
  if (Array.isArray(wish?.listIds)) {
    return [...new Set(wish.listIds.filter(Boolean))];
  }
  const holidayId = findHolidayListId(lists);
  return holidayId ? [holidayId] : [];
}

/**
 * Maps a wish's effective list IDs to full list objects that currently exist.
 */
export function resolveWishLists(wish, lists = []) {
  const byId = new Map(lists.map(list => [list.id, list]));
  return getEffectiveListIds(wish, lists)
    .map(id => byId.get(id))
    .filter(Boolean);
}

/**
 * Formats the eyebrow list badge label for a wish on the Dashboard activity feed
 * (e.g. "Holiday" or "Holiday · Birthday").
 * Never exposes private list names unless `allowPrivate` is explicitly true
 * (used only for private wishes already shared with the signed-in viewer).
 */
export function formatActivityListBadge(wish, ownerLists = [], { allowPrivate = false } = {}) {
  const rawCatalog = ownerLists.length > 0 ? ownerLists : STARTER_LISTS;
  const catalog = allowPrivate ? rawCatalog : rawCatalog.filter(list => !list.isPrivate);
  if (!Array.isArray(wish?.listIds)) {
    const holidayId = findHolidayListId(catalog);
    const holidayList = holidayId ? catalog.find(list => list.id === holidayId) : null;
    return holidayList?.name || 'Holiday';
  }

  const resolved = resolveWishLists(wish, catalog);
  if (resolved.length > 0) {
    return resolved.map(list => list.name).join(' · ');
  }

  // Fallback if wish has listIds that aren't in STARTER_LISTS while ownerLists is still loading
  const starterById = new Map(STARTER_LISTS.map(list => [list.id, list.name]));
  const starterNames = wish.listIds.map(id => starterById.get(id)).filter(Boolean);
  if (starterNames.length > 0) {
    return starterNames.join(' · ');
  }

  if (wish.listIds.length > 0 && Array.isArray(wish.tags) && wish.tags.length > 0) {
    const privateNames = allowPrivate
      ? new Set()
      : new Set(rawCatalog.filter(l => l.isPrivate).map(l => (l.name || '').trim().toLowerCase()));
    const safeTags = [...new Set(wish.tags.filter(Boolean))].filter(
      tag => !privateNames.has(String(tag).trim().toLowerCase())
    );
    if (safeTags.length > 0) return safeTags.join(' · ');
  }

  return '';
}

/**
 * Checks whether a wish should appear when viewing `activeListId`.
 */
export function wishMatchesList(wish, activeListId, lists = []) {
  if (!activeListId || activeListId === ALL_LISTS_ID) return true;
  return getEffectiveListIds(wish, lists).includes(activeListId);
}

/**
 * Smart default list selection when opening "Add a wish":
 * - If viewing a specific list, pre-select that list.
 * - If viewing "All Wishes", default to "Everyday" (falling back to first public list, then first list).
 */
export function getDefaultSelectedListIds(activeListId, lists = []) {
  if (activeListId && activeListId !== ALL_LISTS_ID && lists.some(list => list.id === activeListId)) {
    return [activeListId];
  }
  const everydayId = findEverydayListId(lists);
  if (everydayId) return [everydayId];
  const firstPublic = lists.find(list => !list.isPrivate);
  if (firstPublic?.id) return [firstPublic.id];
  return lists[0]?.id ? [lists[0].id] : [];
}

/**
 * Computes the updated `listIds` when moving a wish to `targetListId`.
 * - If currently viewing a specific list (`activeListId !== 'all'`), replaces
 *   `activeListId` with `targetListId` while keeping any other lists intact.
 * - If viewing "All Wishes", replaces all list IDs with `[targetListId]`.
 */
export function computeMoveListIds(wish, activeListId, targetListId, lists = []) {
  if (!targetListId) return getEffectiveListIds(wish, lists);
  if (!activeListId || activeListId === ALL_LISTS_ID) {
    return [targetListId];
  }
  const current = getEffectiveListIds(wish, lists);
  const withoutCurrent = current.filter(id => id !== activeListId);
  return [...new Set([...withoutCurrent, targetListId])];
}

/**
 * Computes the updated `listIds` when copying/adding a wish onto additional lists.
 */
export function computeCopyListIds(wish, targetListIds = [], lists = []) {
  const current = getEffectiveListIds(wish, lists);
  const additions = (Array.isArray(targetListIds) ? targetListIds : [targetListIds]).filter(Boolean);
  return [...new Set([...current, ...additions])];
}

/**
 * Computes the updated `listIds` for a wish when `deletedListId` is deleted.
 * Returns null if the wish does not need a Firestore write.
 */
export function computeListIdsAfterListDelete(wish, deletedListId, lists = []) {
  if (!deletedListId) return null;
  if (Array.isArray(wish?.listIds)) {
    if (!wish.listIds.includes(deletedListId)) return null;
    return wish.listIds.filter(id => id !== deletedListId);
  }
  // Legacy wish without `listIds`: if deleting the Holiday list, explicitly persist `[]`
  // so it remains safe in "All Wishes" without dangling references.
  const holidayId = findHolidayListId(lists);
  if (holidayId && holidayId === deletedListId) {
    return [];
  }
  return null;
}

/**
 * Builds the Firestore update payload (`listIds`, `isPrivate`, `sharedWith`, plus synced `theme` & `tags`).
 * When a wish is public (`isPrivate: false`), only public list names are written to
 * `theme` and `tags` so private list names never leak to friends.
 */
export function buildWishListFields(nextListIds = [], lists = [], { wasPrivate = false, ownerUid = null } = {}) {
  const deduped = [...new Set(nextListIds.filter(Boolean))];
  const byId = new Map(lists.map(list => [list.id, list]));
  const matched = deduped.map(id => byId.get(id)).filter(Boolean);
  const isPrivate = shouldWishBePrivate(deduped, lists, { wasPrivate });
  const visibleMatched = isPrivate ? matched : matched.filter(list => !list.isPrivate);
  return {
    listIds: deduped,
    isPrivate,
    sharedWith: isPrivate ? computeWishSharedWith(deduped, lists, ownerUid) : [],
    theme: visibleMatched[0]?.name || 'Wish',
    tags: visibleMatched.map(list => list.name)
  };
}

/**
 * Strips client-only transient metadata (`id`, `collectionName`) before writing
 * a full wish document when migrating it between `wishes` and `users/{uid}/privateWishes`.
 */
export function stripWishMeta(wish = {}) {
  const copy = { ...wish };
  delete copy.id;
  delete copy.collectionName;
  return copy;
}

/**
 * Dispatches the app-wide wish toast event with an optional message.
 */
export function notifyWishToast(message) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('aura-wish-saved', { detail: { message } }));
  }
}

/* =========================================================================
   Firestore Operations (lazy-imported so pure helpers run cleanly in Node)
   ========================================================================= */

async function commitOperationsInBatches(db, operations) {
  if (!operations.length) return;
  const { writeBatch } = await import('firebase/firestore');
  const MAX_BATCH_OPS = 400; // safely under Firestore's 500-op batch limit
  let batch = writeBatch(db);
  let count = 0;

  for (const op of operations) {
    const cost = op.type === 'move' ? 2 : 1;
    if (count + cost > MAX_BATCH_OPS) {
      await batch.commit();
      batch = writeBatch(db);
      count = 0;
    }
    if (op.type === 'set') {
      batch.set(op.ref, op.data, op.options || {});
    } else if (op.type === 'update') {
      batch.update(op.ref, op.data);
    } else if (op.type === 'delete') {
      batch.delete(op.ref);
    } else if (op.type === 'move') {
      batch.set(op.toRef, op.data);
      batch.delete(op.fromRef);
    }
    count += cost;
  }

  if (count > 0) {
    await batch.commit();
  }
}

async function fetchAllOwnerWishes(db, uid) {
  const { collection, query, where, getDocs } = await import('firebase/firestore');
  const publicPath = 'wishes';
  const privatePath = privateWishesCollectionPath(uid);

  const [publicSnap, privateSnap] = await Promise.all([
    getDocs(query(collection(db, publicPath), where('ownerId', '==', uid))),
    getDocs(collection(db, privatePath))
  ]);

  const docs = [];
  publicSnap.forEach(d => {
    docs.push({ id: d.id, ref: d.ref, collectionName: publicPath, data: d.data(), isPrivateDoc: false });
  });
  privateSnap.forEach(d => {
    docs.push({ id: d.id, ref: d.ref, collectionName: privatePath, data: d.data(), isPrivateDoc: true });
  });
  return docs;
}

export async function seedStarterLists(db, uid) {
  if (!uid) return [];
  const { doc, writeBatch } = await import('firebase/firestore');
  const batch = writeBatch(db);
  const now = new Date().toISOString();

  const seeded = STARTER_LISTS.map(starter => {
    const payload = {
      id: starter.id,
      name: starter.name,
      icon: starter.icon,
      createdAt: now,
      isDefault: true,
      isPrivate: false
    };
    batch.set(doc(db, 'users', uid, 'lists', starter.id), payload, { merge: true });
    return payload;
  });

  batch.set(doc(db, 'users', uid), { listsSeeded: true }, { merge: true });
  await batch.commit();
  return seeded;
}

export async function createUserList(db, uid, { name, icon = '', isPrivate = false, sharedWith = [] }) {
  const trimmedName = (name || '').trim();
  if (!uid || !trimmedName) throw new Error('List name is required.');
  const { collection, doc, setDoc } = await import('firebase/firestore');
  const targetCollection = isPrivate ? privateListsCollectionPath(uid) : `users/${uid}/lists`;
  const listRef = doc(collection(db, targetCollection));
  const normalizedSharedWith = isPrivate ? normalizeSharedWith(sharedWith, uid) : [];
  const payload = {
    id: listRef.id,
    name: trimmedName,
    icon: (icon || '').trim(),
    createdAt: new Date().toISOString(),
    isDefault: false,
    isPrivate: Boolean(isPrivate),
    sharedWith: normalizedSharedWith
  };
  await setDoc(listRef, payload);
  return payload;
}

export async function renameUserList(db, uid, listId, { name, icon = '' }) {
  const trimmedName = (name || '').trim();
  if (!uid || !listId || !trimmedName) throw new Error('List name is required.');
  const { doc, updateDoc } = await import('firebase/firestore');
  await updateDoc(doc(db, 'users', uid, 'lists', listId), {
    name: trimmedName,
    icon: (icon || '').trim()
  });
}

/**
 * Updates a list's name, icon, privacy setting, and/or `sharedWith` audience.
 * - When `isPrivate` changes, atomically moves the list doc between `users/{uid}/lists`
 *   and `users/{uid}/privateLists` and migrates affected wishes between `wishes` and
 *   `users/{uid}/privateWishes`.
 * - When `sharedWith` changes on a private list, syncs `sharedWith` on every private
 *   wish referencing that list so Firestore rules stay strictly aligned.
 * Returns `{ ...updatedList, newlyInvitedUids }`.
 */
export async function updateUserList(db, uid, existingList, { name, icon = '', isPrivate, sharedWith }, allLists = []) {
  const trimmedName = (name || '').trim();
  if (!uid || !existingList?.id || !trimmedName) throw new Error('List name is required.');
  const { doc, updateDoc } = await import('firebase/firestore');

  const wasPrivate = Boolean(existingList.isPrivate);
  const nextPrivate = isPrivate === undefined ? wasPrivate : Boolean(isPrivate);
  const cleanedIcon = (icon || '').trim();
  const listId = existingList.id;
  const prevSharedWith = wasPrivate ? normalizeSharedWith(existingList.sharedWith, uid) : [];
  const nextSharedWith = nextPrivate
    ? normalizeSharedWith(sharedWith === undefined ? existingList.sharedWith : sharedWith, uid)
    : [];
  const sharedChanged =
    prevSharedWith.length !== nextSharedWith.length ||
    prevSharedWith.some((id, idx) => id !== nextSharedWith[idx]);
  const newlyInvitedUids = nextPrivate
    ? computeNewlyInvitedUids(prevSharedWith, nextSharedWith, uid)
    : [];

  if (wasPrivate === nextPrivate && !sharedChanged) {
    const colPath = nextPrivate ? privateListsCollectionPath(uid) : `users/${uid}/lists`;
    await updateDoc(doc(db, colPath, listId), {
      name: trimmedName,
      icon: cleanedIcon
    });
    return {
      ...existingList,
      name: trimmedName,
      icon: cleanedIcon,
      isPrivate: nextPrivate,
      sharedWith: nextSharedWith,
      newlyInvitedUids: []
    };
  }

  const nextList = {
    ...existingList,
    id: listId,
    name: trimmedName,
    icon: cleanedIcon,
    isPrivate: nextPrivate,
    sharedWith: nextSharedWith
  };
  const nextLists = allLists.map(l => (l.id === listId ? nextList : l));

  const operations = [];
  if (wasPrivate !== nextPrivate) {
    const fromListRef = doc(db, wasPrivate ? privateListsCollectionPath(uid) : `users/${uid}/lists`, listId);
    const toListRef = doc(db, nextPrivate ? privateListsCollectionPath(uid) : `users/${uid}/lists`, listId);
    operations.push({ type: 'move', fromRef: fromListRef, toRef: toListRef, data: nextList });
  } else {
    const colPath = nextPrivate ? privateListsCollectionPath(uid) : `users/${uid}/lists`;
    operations.push({
      type: 'update',
      ref: doc(db, colPath, listId),
      data: { name: trimmedName, icon: cleanedIcon, sharedWith: nextSharedWith }
    });
  }

  const ownerWishes = await fetchAllOwnerWishes(db, uid);
  const privateWishPath = privateWishesCollectionPath(uid);

  for (const wishEntry of ownerWishes) {
    const effectiveIds = getEffectiveListIds(wishEntry.data, allLists);
    if (!effectiveIds.includes(listId)) continue;

    const fields = buildWishListFields(effectiveIds, nextLists, {
      wasPrivate: wishEntry.isPrivateDoc,
      ownerUid: uid
    });
    const nextIsPrivate = fields.isPrivate;

    if (nextIsPrivate !== wishEntry.isPrivateDoc) {
      const targetPath = nextIsPrivate ? privateWishPath : 'wishes';
      operations.push({
        type: 'move',
        fromRef: wishEntry.ref,
        toRef: doc(db, targetPath, wishEntry.id),
        data: { ...stripWishMeta(wishEntry.data), ...fields, ownerId: wishEntry.data.ownerId || uid }
      });
    } else {
      operations.push({
        type: 'update',
        ref: wishEntry.ref,
        data: fields
      });
    }
  }

  await commitOperationsInBatches(db, operations);
  return { ...nextList, newlyInvitedUids };
}

/**
 * Deletes a list document from `users/{uid}/lists` or `users/{uid}/privateLists`
 * and removes `listId` from every wish referencing it. NEVER deletes any wishes.
 * Wishes that were private remain private even if `listIds` becomes empty.
 */
export async function deleteUserList(db, uid, listId, lists = []) {
  if (!uid || !listId) return;
  const { doc } = await import('firebase/firestore');

  const targetList = lists.find(list => list.id === listId);
  const remainingLists = lists.filter(list => list.id !== listId);
  const ownerWishes = await fetchAllOwnerWishes(db, uid);
  const privateWishPath = privateWishesCollectionPath(uid);

  const operations = [];
  for (const wishEntry of ownerWishes) {
    const nextListIds = computeListIdsAfterListDelete(wishEntry.data, listId, lists);
    if (nextListIds === null) continue;

    const fields = buildWishListFields(nextListIds, remainingLists, { wasPrivate: wishEntry.isPrivateDoc });
    const nextIsPrivate = fields.isPrivate;

    if (nextIsPrivate !== wishEntry.isPrivateDoc) {
      const targetPath = nextIsPrivate ? privateWishPath : 'wishes';
      operations.push({
        type: 'move',
        fromRef: wishEntry.ref,
        toRef: doc(db, targetPath, wishEntry.id),
        data: { ...stripWishMeta(wishEntry.data), ...fields, ownerId: wishEntry.data.ownerId || uid }
      });
    } else {
      operations.push({
        type: 'update',
        ref: wishEntry.ref,
        data: fields
      });
    }
  }

  const listCollectionPath = targetList?.isPrivate
    ? privateListsCollectionPath(uid)
    : `users/${uid}/lists`;
  operations.push({
    type: 'delete',
    ref: doc(db, listCollectionPath, listId)
  });

  await commitOperationsInBatches(db, operations);
}

/**
 * Persists a wish update (for edit, move, or copy), atomically migrating the document
 * between `wishes` and `users/{uid}/privateWishes` whenever its privacy changes.
 * Returns `{ id, collectionName, isPrivate }`.
 */
export async function persistWishListMutation(db, uid, wish, fields) {
  const { doc, updateDoc, writeBatch } = await import('firebase/firestore');
  const currentPath = wish.collectionName || 'wishes';
  const currentlyPrivate = isPrivateWish(wish);
  const nextPrivate = Boolean(fields.isPrivate);
  const ownerId = wish.ownerId || uid;
  const targetPath = nextPrivate ? privateWishesCollectionPath(ownerId) : 'wishes';

  if (currentlyPrivate === nextPrivate) {
    await updateDoc(doc(db, currentPath, wish.id), fields);
    return { id: wish.id, collectionName: currentPath, isPrivate: nextPrivate };
  }

  const batch = writeBatch(db);
  batch.set(doc(db, targetPath, wish.id), {
    ...stripWishMeta(wish),
    ...fields,
    ownerId
  });
  batch.delete(doc(db, currentPath, wish.id));
  await batch.commit();

  return { id: wish.id, collectionName: targetPath, isPrivate: nextPrivate };
}

export async function moveWishToList(db, wish, activeListId, targetListId, lists = []) {
  const nextListIds = computeMoveListIds(wish, activeListId, targetListId, lists);
  const fields = buildWishListFields(nextListIds, lists, { wasPrivate: isPrivateWish(wish) });
  await persistWishListMutation(db, wish.ownerId, wish, fields);
  return nextListIds;
}

export async function copyWishToLists(db, wish, targetListIds, lists = []) {
  const nextListIds = computeCopyListIds(wish, targetListIds, lists);
  const fields = buildWishListFields(nextListIds, lists, { wasPrivate: isPrivateWish(wish) });
  await persistWishListMutation(db, wish.ownerId, wish, fields);
  return nextListIds;
}
