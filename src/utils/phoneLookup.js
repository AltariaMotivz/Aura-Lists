import { hashPhoneNumber } from './phone.js';

let cachedTools = null;
async function getFirestoreTools() {
  if (cachedTools) return cachedTools;
  const { db } = await import('../firebase.js');
  const firestore = await import('firebase/firestore');
  cachedTools = { db, ...firestore };
  return cachedTools;
}

/**
 * Creates or removes the user's hashed entry in `phoneLookup/{hash}`.
 * Stores only `{ uid, updatedAt }` so raw phone numbers are never placed in the lookup doc.
 */
export async function syncPhoneLookup(uid, phoneNumber, discoverable = true, toolsOverride = null) {
  if (!uid || !phoneNumber) return { ok: false, reason: 'missing-input' };
  const hash = await hashPhoneNumber(phoneNumber);
  if (!hash) return { ok: false, reason: 'invalid-phone' };

  const { db, doc, getDoc, setDoc, deleteDoc } = toolsOverride || (await getFirestoreTools());
  const lookupRef = doc(db, 'phoneLookup', hash);

  if (discoverable) {
    await setDoc(lookupRef, {
      uid,
      updatedAt: new Date().toISOString()
    });
  } else {
    const existing = await getDoc(lookupRef);
    if (existing.exists() && existing.data()?.uid === uid) {
      await deleteDoc(lookupRef);
    }
  }

  return { ok: true, hash };
}

/**
 * Ensures a signed-in user's hashed phoneLookup entry matches their privacy setting,
 * and scrubs any legacy plaintext `phoneNumber` from their public `users/{uid}` doc.
 */
export async function ensurePhonePrivacySync(uid, phoneNumber, profile = {}, toolsOverride = null) {
  if (!uid || !phoneNumber) return null;
  const hash = await hashPhoneNumber(phoneNumber);
  if (!hash) return null;

  const tools = toolsOverride || (await getFirestoreTools());
  const { db, doc, getDoc, setDoc, deleteDoc, updateDoc, deleteField } = tools;
  const discoverable = profile.discoverableByPhone !== false;
  const lookupRef = doc(db, 'phoneLookup', hash);

  const existingLookup = await getDoc(lookupRef);
  if (discoverable) {
    if (!existingLookup.exists() || existingLookup.data()?.uid !== uid) {
      await setDoc(lookupRef, {
        uid,
        updatedAt: new Date().toISOString()
      });
    }
  } else if (existingLookup.exists() && existingLookup.data()?.uid === uid) {
    await deleteDoc(lookupRef);
  }

  const profileUpdates = {};
  if (profile.discoverableByPhone === undefined) {
    profileUpdates.discoverableByPhone = true;
  }
  if (Object.prototype.hasOwnProperty.call(profile, 'phoneNumber')) {
    profileUpdates.phoneNumber = deleteField();
  }

  if (Object.keys(profileUpdates).length > 0) {
    await updateDoc(doc(db, 'users', uid), profileUpdates);
    return {
      discoverableByPhone: profileUpdates.discoverableByPhone ?? discoverable,
      scrubbedPhoneNumber: Object.prototype.hasOwnProperty.call(profile, 'phoneNumber')
    };
  }

  return null;
}

/**
 * Updates the user's phone discoverability preference on `users/{uid}`
 * and adds/removes their hashed `phoneLookup/{hash}` document.
 */
export async function setPhoneDiscoverability(uid, phoneNumber, discoverable, toolsOverride = null) {
  if (!uid) throw new Error('User ID is required.');
  const tools = toolsOverride || (await getFirestoreTools());
  const { db, doc, updateDoc, deleteField } = tools;
  const nextDiscoverable = Boolean(discoverable);

  if (phoneNumber) {
    await syncPhoneLookup(uid, phoneNumber, nextDiscoverable, tools);
  }

  await updateDoc(doc(db, 'users', uid), {
    discoverableByPhone: nextDiscoverable,
    phoneNumber: deleteField()
  });

  return nextDiscoverable;
}

/**
 * Looks up a single user by exact phone number using the hashed `phoneLookup` collection.
 * Returns the user profile `{ id, ...data }` or null if not found or opted out.
 */
export async function findUserByPhone(phoneInput, toolsOverride = null) {
  const hash = await hashPhoneNumber(phoneInput);
  if (!hash) return null;

  const { db, doc, getDoc } = toolsOverride || (await getFirestoreTools());
  const lookupSnap = await getDoc(doc(db, 'phoneLookup', hash));
  if (!lookupSnap.exists()) return null;

  const targetUid = lookupSnap.data()?.uid;
  if (!targetUid) return null;

  const userSnap = await getDoc(doc(db, 'users', targetUid));
  if (!userSnap.exists()) return null;

  const userData = userSnap.data();
  if (userData?.discoverableByPhone === false) return null;

  return { id: userSnap.id, ...userData };
}
