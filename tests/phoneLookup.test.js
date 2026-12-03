import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePhoneNumber,
  looksLikePhoneInput,
  hashPhoneNumber,
  maskPhoneNumber
} from '../src/utils/phone.js';
import {
  syncPhoneLookup,
  ensurePhonePrivacySync,
  setPhoneDiscoverability,
  findUserByPhone
} from '../src/utils/phoneLookup.js';
import { runPhoneMigration } from '../scripts/migrate-phone-lookup.mjs';

const DELETE_SENTINEL = Symbol('deleteField');

function createFakeClientFirestore(initial = {}) {
  const store = {
    users: new Map(Object.entries(initial.users || {})),
    phoneLookup: new Map(Object.entries(initial.phoneLookup || {}))
  };

  const doc = (_db, col, id) => ({ col, id });
  const getDoc = async (ref) => {
    const data = store[ref.col]?.get(ref.id);
    return {
      id: ref.id,
      exists: () => data !== undefined,
      data: () => (data ? { ...data } : undefined)
    };
  };
  const setDoc = async (ref, data) => {
    store[ref.col].set(ref.id, { ...data });
  };
  const deleteDoc = async (ref) => {
    store[ref.col].delete(ref.id);
  };
  const updateDoc = async (ref, updates) => {
    const prev = store[ref.col].get(ref.id) || {};
    const next = { ...prev };
    for (const [key, value] of Object.entries(updates)) {
      if (value === DELETE_SENTINEL) delete next[key];
      else next[key] = value;
    }
    store[ref.col].set(ref.id, next);
  };
  const deleteField = () => DELETE_SENTINEL;

  return { store, tools: { db: {}, doc, getDoc, setDoc, deleteDoc, updateDoc, deleteField } };
}

test('normalizePhoneNumber normalizes US and international formats to E.164', () => {
  assert.equal(normalizePhoneNumber('(201) 555-0123'), '+12015550123');
  assert.equal(normalizePhoneNumber('201-555-0123'), '+12015550123');
  assert.equal(normalizePhoneNumber('201.555.0123'), '+12015550123');
  assert.equal(normalizePhoneNumber('2015550123'), '+12015550123');
  assert.equal(normalizePhoneNumber('1 (201) 555-0123'), '+12015550123');
  assert.equal(normalizePhoneNumber('+1 201 555 0123'), '+12015550123');
  assert.equal(normalizePhoneNumber('+44 7700 900077'), '+447700900077');
});

test('normalizePhoneNumber rejects partial numbers, usernames, and malformed input', () => {
  assert.equal(normalizePhoneNumber('555-0123'), null);
  assert.equal(normalizePhoneNumber('+123'), null);
  assert.equal(normalizePhoneNumber('+0123456789'), null);
  assert.equal(normalizePhoneNumber('@alex123'), null);
  assert.equal(normalizePhoneNumber('Luna Star'), null);
  assert.equal(normalizePhoneNumber('201+555-0123'), null);
  assert.equal(normalizePhoneNumber(''), null);
});

test('looksLikePhoneInput distinguishes phone attempts from names and usernames', () => {
  assert.equal(looksLikePhoneInput('555-123'), true);
  assert.equal(looksLikePhoneInput('+1 201'), true);
  assert.equal(looksLikePhoneInput('(201) 555-0123'), true);
  assert.equal(looksLikePhoneInput('Luna'), false);
  assert.equal(looksLikePhoneInput('@luna99'), false);
  assert.equal(looksLikePhoneInput('12'), false);
});

test('hashPhoneNumber produces deterministic 64-char SHA-256 hex across equivalent formats', async () => {
  const h1 = await hashPhoneNumber('(201) 555-0123');
  const h2 = await hashPhoneNumber('+12015550123');
  const h3 = await hashPhoneNumber('1-201-555-0123');
  const other = await hashPhoneNumber('(201) 555-0199');

  assert.match(h1, /^[a-f0-9]{64}$/);
  assert.equal(h1, h2);
  assert.equal(h2, h3);
  assert.notEqual(h1, other);
  assert.equal(await hashPhoneNumber('not-a-phone'), null);
});

test('maskPhoneNumber hides all digits except the last 4', () => {
  assert.equal(maskPhoneNumber('+12015550123'), '•••-•••-0123');
  assert.equal(maskPhoneNumber('12'), '');
});

test('syncPhoneLookup and findUserByPhone store only hashed uid and support exact lookup', async () => {
  const { store, tools } = createFakeClientFirestore({
    users: {
      u1: { displayName: 'Kai', username: 'kai', discoverableByPhone: true }
    }
  });

  const syncRes = await syncPhoneLookup('u1', '+12015550123', true, tools);
  assert.equal(syncRes.ok, true);
  assert.equal(store.phoneLookup.size, 1);

  const storedEntry = store.phoneLookup.get(syncRes.hash);
  assert.equal(storedEntry.uid, 'u1');
  assert.equal('phoneNumber' in storedEntry, false);

  const found = await findUserByPhone('(201) 555-0123', tools);
  assert.equal(found?.id, 'u1');
  assert.equal(found?.displayName, 'Kai');

  assert.equal(await findUserByPhone('(201) 555-9999', tools), null);
});

test('setPhoneDiscoverability removes phoneLookup entry and blocks discovery when turned off', async () => {
  const { store, tools } = createFakeClientFirestore({
    users: {
      u1: { displayName: 'Kai', username: 'kai', phoneNumber: '+12015550123', discoverableByPhone: true }
    }
  });

  await syncPhoneLookup('u1', '+12015550123', true, tools);
  assert.ok(await findUserByPhone('201-555-0123', tools));

  await setPhoneDiscoverability('u1', '+12015550123', false, tools);
  assert.equal(store.phoneLookup.size, 0);
  assert.equal(store.users.get('u1').discoverableByPhone, false);
  assert.equal('phoneNumber' in store.users.get('u1'), false);
  assert.equal(await findUserByPhone('201-555-0123', tools), null);

  // Turning off again when lookup doc is already absent should succeed cleanly.
  await setPhoneDiscoverability('u1', '+12015550123', false, tools);
  assert.equal(store.phoneLookup.size, 0);

  // Turning back on restores lookup.
  await setPhoneDiscoverability('u1', '+12015550123', true, tools);
  assert.equal(store.phoneLookup.size, 1);
  assert.equal((await findUserByPhone('+12015550123', tools))?.id, 'u1');
});

test('ensurePhonePrivacySync backfills lookup and scrubs legacy phoneNumber while honoring opt-out', async () => {
  const { store, tools } = createFakeClientFirestore({
    users: {
      legacy: { displayName: 'Seb', phoneNumber: '+12015550123' },
      optedOut: { displayName: 'Noa', phoneNumber: '+12015550199', discoverableByPhone: false }
    }
  });

  const legacyRes = await ensurePhonePrivacySync('legacy', '+12015550123', store.users.get('legacy'), tools);
  assert.deepEqual(legacyRes, { discoverableByPhone: true, scrubbedPhoneNumber: true });
  assert.equal('phoneNumber' in store.users.get('legacy'), false);
  assert.equal((await findUserByPhone('2015550123', tools))?.id, 'legacy');

  const optOutRes = await ensurePhonePrivacySync('optedOut', '+12015550199', store.users.get('optedOut'), tools);
  assert.deepEqual(optOutRes, { discoverableByPhone: false, scrubbedPhoneNumber: true });
  assert.equal('phoneNumber' in store.users.get('optedOut'), false);
  assert.equal(await findUserByPhone('2015550199', tools), null);
});

test('runPhoneMigration dry run writes nothing; apply populates phoneLookup and scrubs phoneNumber', async () => {
  const users = {
    u1: { displayName: 'Kai', phoneNumber: '+12015550123' },
    u2: { displayName: 'Noa', phoneNumber: '+12015550199', discoverableByPhone: false },
    u3: { displayName: 'AuthOnly' }
  };

  function makeAdminDb() {
    const sets = [];
    const updates = [];
    const ids = Object.keys(users).sort();
    const usersQuery = (after = null, size = Infinity) => ({
      orderBy: () => usersQuery(after, size),
      limit: n => usersQuery(after, n),
      startAfter: d => usersQuery(d.id, size),
      get: async () => {
        const docs = ids
          .filter(id => after === null || id > after)
          .slice(0, size)
          .map(id => ({ id, ref: { col: 'users', id }, data: () => users[id] }));
        return { docs, empty: !docs.length, size: docs.length };
      }
    });
    return {
      sets,
      updates,
      collection: (name) => {
        if (name === 'users') return usersQuery();
        if (name === 'phoneLookup') return { doc: id => ({ col: 'phoneLookup', id }) };
        throw new Error(`Unexpected collection ${name}`);
      },
      batch: () => {
        const ops = [];
        return {
          set: (ref, data) => ops.push({ type: 'set', ref, data }),
          update: (ref, data) => ops.push({ type: 'update', ref, data }),
          commit: async () => {
            for (const op of ops) {
              if (op.type === 'set') sets.push(op);
              if (op.type === 'update') updates.push(op);
            }
          }
        };
      }
    };
  }

  const fakeAuth = {
    listUsers: async () => ({
      users: [{ uid: 'u3', phoneNumber: '+13105550188' }],
      pageToken: undefined
    })
  };

  const dryDb = makeAdminDb();
  const dryStats = await runPhoneMigration(dryDb, {
    auth: fakeAuth,
    apply: false,
    deleteFieldValue: DELETE_SENTINEL,
    log: () => {}
  });
  assert.equal(dryDb.sets.length, 0);
  assert.equal(dryDb.updates.length, 0);
  assert.deepEqual(dryStats, {
    scanned: 3,
    lookupsWritten: 2,
    optedOutSkipped: 1,
    phonesScrubbed: 2,
    missingPhone: 0
  });

  const liveDb = makeAdminDb();
  await runPhoneMigration(liveDb, {
    auth: fakeAuth,
    apply: true,
    deleteFieldValue: DELETE_SENTINEL,
    log: () => {}
  });

  const expectedU1Hash = await hashPhoneNumber('+12015550123');
  const expectedU3Hash = await hashPhoneNumber('+13105550188');
  assert.deepEqual(
    liveDb.sets.map(op => ({ id: op.ref.id, uid: op.data.uid })),
    [
      { id: expectedU1Hash, uid: 'u1' },
      { id: expectedU3Hash, uid: 'u3' }
    ]
  );

  const u1Update = liveDb.updates.find(op => op.ref.id === 'u1');
  assert.equal(u1Update.data.phoneNumber, DELETE_SENTINEL);
  assert.equal(u1Update.data.discoverableByPhone, true);

  const u2Update = liveDb.updates.find(op => op.ref.id === 'u2');
  assert.equal(u2Update.data.phoneNumber, DELETE_SENTINEL);
  assert.equal('discoverableByPhone' in u2Update.data, false);
});
