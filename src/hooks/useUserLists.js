import { useEffect, useRef, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { STARTER_LISTS, sortUserLists, seedStarterLists } from '../utils/lists';

/**
 * Subscribes to `users/{userId}/lists`.
 * - For the signed-in owner (`autoSeed: true`), automatically seeds the 3 default
 *   starter lists ("Holiday", "Birthday", "Everyday") if the user has no lists yet
 *   and hasn't already been seeded.
 * - For read-only friend views (`autoSeed: false`), falls back to virtual starter lists
 *   when the friend hasn't migrated/created lists yet so legacy wishes still resolve.
 */
export default function useUserLists(userId, { autoSeed = false, listsSeeded = false } = {}) {
  const [state, setState] = useState({ userId: null, lists: [], loading: Boolean(userId), error: false });
  const seededForUidRef = useRef(null);

  useEffect(() => {
    if (!userId) return;

    const listsRef = collection(db, 'users', userId, 'lists');
    const unsubscribe = onSnapshot(
      listsRef,
      (snapshot) => {
        if (snapshot.empty) {
          if (autoSeed && !listsSeeded && seededForUidRef.current !== userId) {
            seededForUidRef.current = userId;
            seedStarterLists(db, userId).catch((err) => {
              console.error('Failed to seed starter lists:', err);
              seededForUidRef.current = null;
              setState({ userId, lists: sortUserLists(STARTER_LISTS), loading: false, error: true });
            });
            return;
          }
          setState({
            userId,
            lists: autoSeed ? [] : sortUserLists(STARTER_LISTS),
            loading: false,
            error: false
          });
          return;
        }

        const docs = snapshot.docs.map(d => ({
          ...d.data(),
          id: d.id
        }));
        setState({ userId, lists: sortUserLists(docs), loading: false, error: false });
      },
      (err) => {
        console.error('Error fetching user lists:', err);
        setState({
          userId,
          lists: sortUserLists(STARTER_LISTS),
          loading: false,
          error: true
        });
      }
    );

    return () => unsubscribe();
  }, [userId, autoSeed, listsSeeded]);

  if (!userId) {
    return { lists: [], loading: false, error: false };
  }

  // While transitioning to a different userId, avoid flashing the previous user's lists
  if (state.userId !== userId) {
    return { lists: autoSeed ? [] : sortUserLists(STARTER_LISTS), loading: true, error: false };
  }

  return { lists: state.lists, loading: state.loading, error: state.error };
}
