import { normalizeUsername } from './search.js';

const LEGACY_PHONE_PATTERN = /^\+?[1-9]\d{1,14}$/;
export const USERNAME_PATTERN = /^[a-z0-9_]{3,30}$/;
export const MAX_DISPLAY_NAME_LENGTH = 60;

export const isLegacyPhoneName = (value) =>
  LEGACY_PHONE_PATTERN.test(String(value || '').replace(/[\s()-]/g, ''));

export const displayName = (value) =>
  LEGACY_PHONE_PATTERN.test(value || '') ? `User …${value.slice(-4)}` : value || 'A new friend';

/**
 * Returns true when an authenticated user has not yet set both a valid
 * display name (non-empty, not a raw phone number) and a valid username.
 */
export function needsProfileSetup(profile) {
  if (!profile) return true;
  const cleanName = String(profile.displayName || '').trim();
  const cleanUsername = normalizeUsername(profile.username);
  if (!cleanName || isLegacyPhoneName(cleanName)) return true;
  if (!cleanUsername) return true;
  return false;
}

/**
 * Validates and normalizes display name and username input for onboarding / profile forms.
 */
export function validateProfileFields({ displayName: rawName, username: rawUsername } = {}) {
  const cleanName = String(rawName || '').trim();
  const cleanUsername = normalizeUsername(rawUsername);

  if (!cleanName) {
    return { valid: false, error: 'Please enter a display name.' };
  }
  if (cleanName.length > MAX_DISPLAY_NAME_LENGTH) {
    return { valid: false, error: `Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.` };
  }
  if (isLegacyPhoneName(cleanName)) {
    return { valid: false, error: 'Please use a name rather than a phone number.' };
  }
  if (!USERNAME_PATTERN.test(cleanUsername)) {
    return { valid: false, error: 'Username must be 3–30 characters using only letters, numbers, or underscores.' };
  }

  return {
    valid: true,
    displayName: cleanName,
    username: cleanUsername
  };
}
