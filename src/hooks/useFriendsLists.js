import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { STARTER_LISTS, sortUserLists, privateListsCollectionPath } from '../utils/lists';

/**
 * Subscribes to `users/{uid}/lists` (and any `privateLists` shared with `viewerUid`)
 * for a set of friend IDs so the Dashboard activity feed can resolve real public
 * and shared-private list names.
 */
export default function useFriendsLists(friendIds = [], viewerUid = null) {
  const key = JSON.stringify([...new Set(friendIds.filter(Boolean))].sort());
  const [listsByUser, setListsByUser] = useState({});

  useEffect(() => {
    const ids = JSON.parse(key);
    if (!ids.length) return;

    const perUser = new Map();
    const publishUser = (uid) => {
      const entry = perUser.get(uid);
      if (!entry) return;
      const merged = sortUserLists([...entry.publicLists, ...entry.privateLists]);
      setListsByUser(prev => ({ ...prev, [uid]: merged }));
    };

    const unsubscribers = [];

    for (const uid of ids) {
      perUser.set(uid, {
        publicLists: sortUserLists(STARTER_LISTS),
        privateLists: []
      });

      unsubscribers.push(
        onSnapshot(
          collection(db, 'users', uid, 'lists'),
          (snapshot) => {
            const entry = perUser.get(uid);
            if (!entry) return;
            entry.publicLists = snapshot.empty
              ? sortUserLists(STARTER_LISTS)
              : sortUserLists(
                  snapshot.docs
                    .map(d => ({ ...d.data(), id: d.id }))
                    .filter(list => list.isPrivate !== true)
                );
            publishUser(uid);
          },
          () => {
            publishUser(uid);
          }
        )
      );

      if (viewerUid && viewerUid !== uid) {
        unsubscribers.push(
          onSnapshot(
            query(
              collection(db, privateListsCollectionPath(uid)),
              where('sharedWith', 'array-contains', viewerUid)
            ),
            (snapshot) => {
              const entry = perUser.get(uid);
              if (!entry) return;
              entry.privateLists = snapshot.docs.map(d => ({
                ...d.data(),
                id: d.id,
                isPrivate: true,
                isSharedWithViewer: true
              }));
              publishUser(uid);
            },
            () => {
              // Permission denied or unavailable private lists simply leave privateLists empty
            }
          )
        );
      }
    }

    return () => {
      unsubscribers.forEach(unsub => unsub());
    };
  }, [key, viewerUid]);

  return listsByUser;
}
