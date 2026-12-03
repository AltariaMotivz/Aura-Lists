import { useEffect, useRef, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import {
  STARTER_LISTS,
  sortUserLists,
  seedStarterLists,
  privateListsCollectionPath
} from '../utils/lists';

/**
 * Subscribes to `users/{userId}/lists` (and, when `includePrivate` is true for the owner,
 * also `users/{userId}/privateLists`).
 * - For the signed-in owner (`autoSeed: true`), automatically seeds the 3 default
 *   starter lists ("Holiday", "Birthday", "Everyday") if the user has no public lists yet
 *   and hasn't already been seeded.
 * - For read-only friend views (`autoSeed: false`, `includePrivate: false`), reads ONLY
 *   public lists and falls back to virtual starter lists when the friend hasn't migrated yet.
 */
export default function useUserLists(
  userId,
  { autoSeed = false, listsSeeded = false, includePrivate = false } = {}
) {
  const [state, setState] = useState({ userId: null, lists: [], loading: Boolean(userId), error: false });
  const seededForUidRef = useRef(null);

  useEffect(() => {
    if (!userId) return;

    let publicDocs = [];
    let privateDocs = [];
    let publicReady = false;
    let privateReady = !includePrivate;
    let hasError = false;

    const publish = () => {
      if (!publicReady || !privateReady) return;
      const merged = sortUserLists([...publicDocs, ...privateDocs]);
      setState({ userId, lists: merged, loading: false, error: hasError });
    };

    const listsRef = collection(db, 'users', userId, 'lists');
    const unsubPublic = onSnapshot(
      listsRef,
      (snapshot) => {
        if (snapshot.empty) {
          if (autoSeed && !listsSeeded && seededForUidRef.current !== userId) {
            seededForUidRef.current = userId;
            seedStarterLists(db, userId).catch((err) => {
              console.error('Failed to seed starter lists:', err);
              seededForUidRef.current = null;
              publicDocs = sortUserLists(STARTER_LISTS);
              publicReady = true;
              hasError = true;
              publish();
            });
            return;
          }
          publicDocs = autoSeed ? [] : sortUserLists(STARTER_LISTS);
          publicReady = true;
          publish();
          return;
        }

        publicDocs = snapshot.docs
          .map(d => ({ ...d.data(), id: d.id, isPrivate: Boolean(d.data()?.isPrivate) }))
          .filter(list => includePrivate || !list.isPrivate);
        publicReady = true;
        publish();
      },
      (err) => {
        console.error('Error fetching user lists:', err);
        publicDocs = sortUserLists(STARTER_LISTS);
        publicReady = true;
        hasError = true;
        publish();
      }
    );

    let unsubPrivate = null;
    if (includePrivate) {
      unsubPrivate = onSnapshot(
        collection(db, privateListsCollectionPath(userId)),
        (snapshot) => {
          privateDocs = snapshot.docs.map(d => ({
            ...d.data(),
            id: d.id,
            isPrivate: true
          }));
          privateReady = true;
          publish();
        },
        (err) => {
          console.error('Error fetching private lists:', err);
          privateDocs = [];
          privateReady = true;
          publish();
        }
      );
    }

    return () => {
      unsubPublic();
      if (unsubPrivate) unsubPrivate();
    };
  }, [userId, autoSeed, listsSeeded, includePrivate]);

  if (!userId) {
    return { lists: [], loading: false, error: false };
  }

  // While transitioning to a different userId, avoid flashing the previous user's lists
  if (state.userId !== userId) {
    return { lists: autoSeed ? [] : sortUserLists(STARTER_LISTS), loading: true, error: false };
  }

  return { lists: state.lists, loading: state.loading, error: state.error };
}
