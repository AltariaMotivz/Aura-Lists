import React, { createContext, useContext, useEffect, useState } from 'react';
import { auth, db } from '../firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { buildSearchableArray, searchableArrayMatches } from '../utils/search';
import { ensurePhonePrivacySync } from '../utils/phoneLookup';

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(true);

  useEffect(() => {
    let activeRequest = 0;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const requestId = ++activeRequest;
      setCurrentUser(user);

      if (user) {
        setProfileLoading(true);
        try {
          // Fetch user profile from Firestore
          const docRef = doc(db, 'users', user.uid);
          const docSnap = await getDoc(docRef);
          if (requestId !== activeRequest) return;

          if (docSnap.exists()) {
            const profile = docSnap.data();
            setUserProfile(profile);
            // Backfill the friend-search index for accounts created before it existed.
            const searchableArray = buildSearchableArray(profile.displayName, profile.username);
            if (!searchableArrayMatches(profile.searchableArray, searchableArray)) {
              updateDoc(docRef, { searchableArray })
                .then(() => setUserProfile(previous => (previous ? { ...previous, searchableArray } : previous)))
                .catch(() => {});
            }
            // Ensure hashed phone lookup is synced and scrub any legacy plaintext phoneNumber from the public user doc.
            if (user.phoneNumber) {
              ensurePhonePrivacySync(user.uid, user.phoneNumber, profile)
                .then((result) => {
                  if (!result) return;
                  setUserProfile((previous) => {
                    if (!previous) return previous;
                    const next = { ...previous, discoverableByPhone: result.discoverableByPhone };
                    if (result.scrubbedPhoneNumber) delete next.phoneNumber;
                    return next;
                  });
                })
                .catch(() => {});
            }
          } else {
            setUserProfile(null);
          }
        } catch {
          if (requestId !== activeRequest) return;
          setUserProfile(null);
        } finally {
          if (requestId === activeRequest) {
            setProfileLoading(false);
            setLoading(false);
          }
        }
      } else {
        setUserProfile(null);
        setProfileLoading(false);
        setLoading(false);
      }
    });

    return () => {
      activeRequest++;
      unsubscribe();
    };
  }, []);

  const value = {
    currentUser,
    userProfile,
    setUserProfile,
    loading,
    profileLoading
  };

  return (
    <AuthContext.Provider value={value}>
      {!loading && children}
    </AuthContext.Provider>
  );
};
