import { useEffect, useRef, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import {
  STARTER_LISTS,
  sortUserLists,
  seedStarterLists,
  privateListsCollectionPath
} from '../utils/lists';

/**
 * Subscribes to `users/{userId}/lists` and:
 * - When `includePrivate` is true (owner): subscribes to all of `users/{userId}/privateLists`.
 * - When `viewerUid` is provided for a friend view (`!includePrivate && viewerUid !== userId`):
 *   subscribes to `users/{userId}/privateLists` where `sharedWith` contains `viewerUid`.
 */
export default function useUserLists(
  userId,
  { autoSeed = false, listsSeeded = false, includePrivate = false, viewerUid = null } = {}
) {
  const [state, setState] = useState({ userId: null, lists: [], loading: Boolean(userId), error: false });
  const seededForUidRef = useRef(null);

  useEffect(() => {
    if (!userId) return;

    const loadSharedPrivate = Boolean(!includePrivate && viewerUid && viewerUid !== userId);
    const shouldSubPrivate = includePrivate || loadSharedPrivate;

    let publicDocs = [];
    let privateDocs = [];
    let publicReady = false;
    let privateReady = !shouldSubPrivate;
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
    if (shouldSubPrivate) {
      const privateRef = collection(db, privateListsCollectionPath(userId));
      const privateSource = includePrivate
        ? privateRef
        : query(privateRef, where('sharedWith', 'array-contains', viewerUid));

      unsubPrivate = onSnapshot(
        privateSource,
        (snapshot) => {
          privateDocs = snapshot.docs.map(d => ({
            ...d.data(),
            id: d.id,
            isPrivate: true,
            isSharedWithViewer: loadSharedPrivate
          }));
          privateReady = true;
          publish();
        },
        (err) => {
          if (includePrivate) {
            console.error('Error fetching private lists:', err);
          }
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
  }, [userId, autoSeed, listsSeeded, includePrivate, viewerUid]);

  if (!userId) {
    return { lists: [], loading: false, error: false };
  }

  // While transitioning to a different userId, avoid flashing the previous user's lists
  if (state.userId !== userId) {
    return { lists: autoSeed ? [] : sortUserLists(STARTER_LISTS), loading: true, error: false };
  }

  return { lists: state.lists, loading: state.loading, error: state.error };
}
