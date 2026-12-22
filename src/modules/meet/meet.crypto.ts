/**
 * AES-256-GCM helpers for encrypting / decrypting Google OAuth tokens at rest.
 *
 * Key derivation: the raw GOOGLE_TOKEN_ENCRYPTION_KEY (must be 32-byte hex or
 * base64 so it encodes exactly 256 bits) is loaded once at module init. If the
 * key is absent we throw at startup rather than silently falling back to
 * plaintext storage.
 *
 * Wire format (base64url, no padding):
 *   <12-byte IV> || <ciphertext> || <16-byte auth-tag>
 * All three parts are stored as one concatenated base64url string.
 */

import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
} from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;   // 96-bit IV, recommended for GCM
const TAG_LENGTH = 16;  // 128-bit auth tag

function loadKey(): Buffer {
  const raw = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY?.trim();
  if (!raw) {
    throw new Error(
      'GOOGLE_TOKEN_ENCRYPTION_KEY is not set. Set it to a 32-byte hex or base64 string.',
    );
  }
  // Accept 64-char hex (256 bits) or base64 that decodes to ≥ 32 bytes
  let key: Buffer;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    key = Buffer.from(raw, 'hex');
  } else {
    key = Buffer.from(raw, 'base64');
  }
  if (key.length < 32) {
    throw new Error(
      'GOOGLE_TOKEN_ENCRYPTION_KEY must encode at least 256 bits (32 bytes).',
    );
  }
  // Derive a fixed 32-byte key to handle any ≥32-byte input
  return createHash('sha256').update(key).digest();
}

let cachedKey: Buffer | null = null;

function getKey(): Buffer {
  if (!cachedKey) {
    cachedKey = loadKey();
  }
  return cachedKey;
}

/** Returns the plaintext if decryption succeeds, null if the key is absent. */
export function isEncryptionAvailable(): boolean {
  try {
    getKey();
    return true;
  } catch {
    return false;
  }
}

/** Encrypt a plaintext string. Returns a compact base64url token. */
export function encrypt(plaintext: string): string {
  const key = getKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, {
    authTagLength: TAG_LENGTH,
  });
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, encrypted, tag]).toString('base64url');
}

/**
 * Decrypt a token produced by `encrypt`.
 * Returns null on any failure (wrong key, tampered data, truncated input)
 * instead of throwing — callers should treat null as "token unavailable".
 */
export function decrypt(token: string): string | null {
  try {
    const key = getKey();
    const buf = Buffer.from(token, 'base64url');
    if (buf.length < IV_LENGTH + TAG_LENGTH + 1) {
      return null;
    }
    const iv = buf.subarray(0, IV_LENGTH);
    const tag = buf.subarray(buf.length - TAG_LENGTH);
    const ciphertext = buf.subarray(IV_LENGTH, buf.length - TAG_LENGTH);
    const decipher = createDecipheriv(ALGORITHM, key, iv, {
      authTagLength: TAG_LENGTH,
    });
    decipher.setAuthTag(tag);
    return decipher.update(ciphertext).toString('utf8') + decipher.final('utf8');
  } catch {
    return null;
  }
}
