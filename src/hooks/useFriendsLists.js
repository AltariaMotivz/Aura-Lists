import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { STARTER_LISTS, sortUserLists } from '../utils/lists';

/**
 * Subscribes to `users/{uid}/lists` for a set of friend IDs so the Dashboard
 * activity feed can resolve real custom list names (falling back to starter
 * lists when a friend hasn't seeded lists yet).
 */
export default function useFriendsLists(friendIds = []) {
  const key = JSON.stringify([...new Set(friendIds.filter(Boolean))].sort());
  const [listsByUser, setListsByUser] = useState({});

  useEffect(() => {
    const ids = JSON.parse(key);
    if (!ids.length) return;

    const unsubscribers = ids.map((uid) =>
      onSnapshot(
        collection(db, 'users', uid, 'lists'),
        (snapshot) => {
          const resolved = snapshot.empty
            ? sortUserLists(STARTER_LISTS)
            : sortUserLists(
                snapshot.docs
                  .map(d => ({ ...d.data(), id: d.id }))
                  .filter(list => list.isPrivate !== true)
              );
          setListsByUser(prev => ({ ...prev, [uid]: resolved }));
        },
        () => {
          setListsByUser(prev => ({
            ...prev,
            [uid]: prev[uid] || sortUserLists(STARTER_LISTS)
          }));
        }
      )
    );

    return () => {
      unsubscribers.forEach(unsub => unsub());
    };
  }, [key]);

  return listsByUser;
}
