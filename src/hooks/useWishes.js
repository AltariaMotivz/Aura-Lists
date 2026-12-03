import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { subscribeWishSources } from '../utils/wishSubscriptions';
import { privateWishesCollectionPath } from '../utils/lists';

export default function useWishes(ownerIds, { includePrivateForUid = null } = {}) {
  const key = JSON.stringify([...new Set(ownerIds.filter(Boolean))].sort());
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ items: [], loading: true, error: false });

  useEffect(() => {
    const parsedIds = JSON.parse(key);
    const includePrivate = Boolean(
      includePrivateForUid && parsedIds.length === 1 && parsedIds[0] === includePrivateForUid
    );

    return subscribeWishSources(
      parsedIds,
      (name, ids, next, fail) => {
        if (name === 'privateWishes') {
          const privatePath = privateWishesCollectionPath(ids[0]);
          return onSnapshot(
            collection(db, privatePath),
            snapshot => {
              next(
                snapshot.docs.map(document => ({
                  ...document.data(),
                  id: document.id,
                  collectionName: privatePath,
                  isPrivate: true
                }))
              );
            },
            fail
          );
        }

        const field = name === 'wishes' ? 'ownerId' : 'userId';
        // Batch friends to reduce listener count without requiring a new composite index.
        const filter = ids.length === 1 ? where(field, '==', ids[0]) : where(field, 'in', ids);
        return onSnapshot(
          query(collection(db, name), filter),
          snapshot => {
            const docs = snapshot.docs
              .map(document => ({ ...document.data(), id: document.id, collectionName: name }))
              .filter(item => includePrivate || item.isPrivate !== true);
            next(docs);
          },
          fail
        );
      },
      setState,
      { includePrivate }
    );
  }, [key, attempt, includePrivateForUid]);

  return { ...state, retry: () => setAttempt(value => value + 1) };
}
