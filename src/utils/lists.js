export const ALL_LISTS_ID = 'all';

export const STARTER_LISTS = [
  { id: 'holiday', name: 'Holiday', icon: '🎄', isDefault: true, order: 0 },
  { id: 'birthday', name: 'Birthday', icon: '🎂', isDefault: true, order: 1 },
  { id: 'everyday', name: 'Everyday', icon: '✨', isDefault: true, order: 2 }
];

export const LIST_ICON_PRESETS = [
  '✨', '🎁', '🎄', '🎂', '💖', '🏡', '✈️', '📚', '💻', '👗', '🌿', '💍', '🎵', '🛍️'
];

const STARTER_ORDER = new Map(STARTER_LISTS.map(list => [list.id, list.order]));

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
 * Legacy fallback: wishes without an array `listIds` resolve to the owner's
 * "Holiday" list name (defaulting to "Holiday").
 */
export function formatActivityListBadge(wish, ownerLists = []) {
  const catalog = ownerLists.length > 0 ? ownerLists : STARTER_LISTS;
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
    return [...new Set(wish.tags.filter(Boolean))].join(' · ');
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
 * - If viewing "All Wishes", default to "Everyday" (falling back to first list).
 */
export function getDefaultSelectedListIds(activeListId, lists = []) {
  if (activeListId && activeListId !== ALL_LISTS_ID && lists.some(list => list.id === activeListId)) {
    return [activeListId];
  }
  const everydayId = findEverydayListId(lists);
  if (everydayId) return [everydayId];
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
 * Builds the Firestore update payload (`listIds`, plus synced `theme` & `tags`
 * for backward compatibility with older UI components).
 */
export function buildWishListFields(nextListIds = [], lists = []) {
  const deduped = [...new Set(nextListIds.filter(Boolean))];
  const byId = new Map(lists.map(list => [list.id, list]));
  const matched = deduped.map(id => byId.get(id)).filter(Boolean);
  return {
    listIds: deduped,
    theme: matched[0]?.name || 'Wish',
    tags: matched.map(list => list.name)
  };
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
      isDefault: true
    };
    batch.set(doc(db, 'users', uid, 'lists', starter.id), payload, { merge: true });
    return payload;
  });

  batch.set(doc(db, 'users', uid), { listsSeeded: true }, { merge: true });
  await batch.commit();
  return seeded;
}

export async function createUserList(db, uid, { name, icon = '' }) {
  const trimmedName = (name || '').trim();
  if (!uid || !trimmedName) throw new Error('List name is required.');
  const { collection, doc, setDoc } = await import('firebase/firestore');
  const listRef = doc(collection(db, 'users', uid, 'lists'));
  const payload = {
    id: listRef.id,
    name: trimmedName,
    icon: (icon || '').trim(),
    createdAt: new Date().toISOString(),
    isDefault: false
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
 * Deletes a list document from `users/{uid}/lists/{listId}` and removes `listId`
 * from every wish referencing it. NEVER deletes any wishes.
 */
export async function deleteUserList(db, uid, listId, lists = []) {
  if (!uid || !listId) return;
  const { collection, query, where, getDocs, doc, writeBatch } = await import('firebase/firestore');

  const remainingLists = lists.filter(list => list.id !== listId);
  const wishesSnap = await getDocs(query(collection(db, 'wishes'), where('ownerId', '==', uid)));

  const pendingUpdates = [];
  wishesSnap.forEach(wishDoc => {
    const data = wishDoc.data();
    const nextListIds = computeListIdsAfterListDelete(data, listId, lists);
    if (nextListIds !== null) {
      pendingUpdates.push({
        ref: wishDoc.ref,
        fields: buildWishListFields(nextListIds, remainingLists)
      });
    }
  });

  // Commit in safe batches (Firestore max 500 ops per batch)
  const CHUNK_SIZE = 400;
  for (let i = 0; i < pendingUpdates.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = pendingUpdates.slice(i, i + CHUNK_SIZE);
    for (const item of slice) {
      batch.update(item.ref, item.fields);
    }
    if (i + CHUNK_SIZE >= pendingUpdates.length) {
      batch.delete(doc(db, 'users', uid, 'lists', listId));
    }
    await batch.commit();
  }

  if (pendingUpdates.length === 0) {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'lists', listId));
    await batch.commit();
  }
}

export async function moveWishToList(db, wish, activeListId, targetListId, lists = []) {
  const { doc, updateDoc } = await import('firebase/firestore');
  const nextListIds = computeMoveListIds(wish, activeListId, targetListId, lists);
  const fields = buildWishListFields(nextListIds, lists);
  const collectionName = wish.collectionName || 'wishes';
  await updateDoc(doc(db, collectionName, wish.id), fields);
  return nextListIds;
}

export async function copyWishToLists(db, wish, targetListIds, lists = []) {
  const { doc, updateDoc } = await import('firebase/firestore');
  const nextListIds = computeCopyListIds(wish, targetListIds, lists);
  const fields = buildWishListFields(nextListIds, lists);
  const collectionName = wish.collectionName || 'wishes';
  await updateDoc(doc(db, collectionName, wish.id), fields);
  return nextListIds;
}
