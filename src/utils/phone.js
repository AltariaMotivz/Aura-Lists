// Shared by the React app, Node tests, and migration scripts (scripts/),
// so keep this file free of browser- or Firebase-specific imports.

const PHONE_INPUT_CHARS = /^\+?[\d\s().-]+$/;
const E164_PATTERN = /^\+[1-9]\d{6,14}$/;
const PHONE_HASH_PREFIX = 'aura-lists:phone:v1:';

/**
 * Normalizes a phone number string to E.164 format (e.g. "+12015550123").
 * - Strips spaces, dashes, dots, and parentheses.
 * - Keeps international country codes when prefixed with "+".
 * - Defaults 10-digit numbers (and 11-digit numbers starting with "1") to "+1".
 * Returns null if the input is not a complete, valid phone number.
 */
export function normalizePhoneNumber(input) {
  const trimmed = String(input ?? '').trim();
  if (!trimmed || !PHONE_INPUT_CHARS.test(trimmed)) return null;

  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  let candidate = null;
  if (trimmed.startsWith('+')) {
    candidate = `+${digits}`;
  } else if (digits.length === 10) {
    candidate = `+1${digits}`;
  } else if (digits.length === 11 && digits.startsWith('1')) {
    candidate = `+${digits}`;
  } else {
    return null;
  }

  return E164_PATTERN.test(candidate) ? candidate : null;
}

/**
 * Returns true if the input looks like a user trying to type a phone number
 * (even if partial/incomplete), rather than a display name or @username.
 */
export function looksLikePhoneInput(input) {
  const trimmed = String(input ?? '').trim();
  if (!trimmed || !PHONE_INPUT_CHARS.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return trimmed.startsWith('+') ? digits.length >= 1 : digits.length >= 3;
}

/**
 * Computes a domain-separated SHA-256 hex digest of a normalized E.164 phone number.
 * Uses Web Crypto (`globalThis.crypto.subtle`), supported in modern browsers and Node 18+.
 * Returns null if the input cannot be normalized to a valid phone number.
 */
export async function hashPhoneNumber(input) {
  const normalized = normalizePhoneNumber(input);
  if (!normalized) return null;

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API is unavailable in this environment.');
  }

  const data = new TextEncoder().encode(`${PHONE_HASH_PREFIX}${normalized}`);
  const hashBuffer = await subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Masks a phone number down to its last 4 digits for privacy-friendly display.
 */
export function maskPhoneNumber(input) {
  const digits = String(input ?? '').replace(/\D/g, '');
  if (digits.length < 4) return '';
  return `•••-•••-${digits.slice(-4)}`;
}
