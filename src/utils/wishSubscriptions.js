import { compareWishesByPriority } from './priority.js';

// Keep legacy data when available; older deployments intentionally deny that collection.
export function wishTime(value) {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value?.seconds === 'number') return value.seconds * 1000;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

export function subscribeWishSources(
  ownerIds,
  listen,
  onChange,
  { includePrivate = false, includeSharedPrivate = false } = {}
) {
  const ids = [...new Set(ownerIds.filter(Boolean))];
  const sources = [];
  for (let i = 0; i < ids.length; i += 10) {
    for (const collection of ['wishes', 'wishlist']) {
      sources.push({ collection, ids: ids.slice(i, i + 10), items: [], pending: true, error: false });
    }
  }
  if (includePrivate && ids.length === 1) {
    sources.push({ collection: 'privateWishes', ids: [ids[0]], items: [], pending: true, error: false });
  } else if (includeSharedPrivate && ids.length > 0) {
    for (const uid of ids) {
      sources.push({ collection: 'sharedPrivateWishes', ids: [uid], items: [], pending: true, error: false });
    }
  }
  let active = true;
  const publish = () => {
    if (!active) return;
    const all = sources.flatMap(source => source.items);
    // Single user's wishlist is sorted by priority (#1, #2... then newest date).
    // Multi-user feeds (dashboard activity) sort chronologically by newest activity.
    const sorted = ids.length === 1
      ? all.sort(compareWishesByPriority)
      : all.sort((a, b) => wishTime(b.createdAt) - wishTime(a.createdAt));

    onChange({
      items: sorted,
      loading: sources.some(source => source.pending),
      error: sources.some(source => source.error)
    });
  };
  publish();
  const unsubscribes = sources.map(source => listen(source.collection, source.ids,
    items => { source.items = items; source.pending = false; source.error = false; publish(); },
    error => {
      source.pending = false;
      source.items = [];
      const isOptionalDenied =
        (source.collection === 'wishlist' || source.collection === 'sharedPrivateWishes') &&
        ['permission-denied', 'firestore/permission-denied'].includes(error?.code);
      source.error = !isOptionalDenied;
      publish();
    }
  ));
  return () => { active = false; unsubscribes.forEach(unsubscribe => unsubscribe()); };
}
