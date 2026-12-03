import test from 'node:test';
import assert from 'node:assert/strict';
import {
  displayName,
  needsProfileSetup,
  validateProfileFields
} from '../src/utils/profile.js';

test('needsProfileSetup requires setup when profile, name, or username is missing or legacy phone', () => {
  assert.equal(needsProfileSetup(null), true);
  assert.equal(needsProfileSetup({}), true);
  assert.equal(needsProfileSetup({ displayName: '', username: '' }), true);
  assert.equal(needsProfileSetup({ displayName: 'Alex', username: '' }), true);
  assert.equal(needsProfileSetup({ displayName: '', username: 'alex_1' }), true);
  assert.equal(needsProfileSetup({ displayName: '+12015550123', username: 'alex_1' }), true);
  assert.equal(needsProfileSetup({ displayName: '   ', username: 'alex_1' }), true);
});

test('needsProfileSetup returns false for complete profiles (including legacy dot usernames)', () => {
  assert.equal(needsProfileSetup({ displayName: 'Alex Rivera', username: 'alex_rivera' }), false);
  assert.equal(needsProfileSetup({ displayName: 'Kai', username: 'kai.creates' }), false);
});

test('validateProfileFields normalizes and accepts valid display name and username', () => {
  const result = validateProfileFields({ displayName: '  Luna Star  ', username: ' @Luna_99 ' });
  assert.deepEqual(result, {
    valid: true,
    displayName: 'Luna Star',
    username: 'luna_99'
  });
});

test('validateProfileFields rejects blank fields, phone display names, and invalid usernames', () => {
  assert.equal(validateProfileFields({ displayName: '   ', username: 'luna_99' }).valid, false);
  assert.equal(validateProfileFields({ displayName: '+12015550123', username: 'luna_99' }).valid, false);
  assert.equal(validateProfileFields({ displayName: '(201) 555-0123', username: 'luna_99' }).valid, false);
  assert.equal(validateProfileFields({ displayName: 'a'.repeat(61), username: 'luna_99' }).valid, false);
  assert.equal(validateProfileFields({ displayName: 'Luna', username: 'ab' }).valid, false);
  assert.equal(validateProfileFields({ displayName: 'Luna', username: 'bad name!' }).valid, false);
  assert.equal(validateProfileFields({ displayName: 'Luna', username: '' }).valid, false);
});

test('displayName masks legacy phone names and provides friendly fallback', () => {
  assert.equal(displayName('+12015550123'), 'User …0123');
  assert.equal(displayName(''), 'A new friend');
  assert.equal(displayName('Alex'), 'Alex');
});
