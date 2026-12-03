const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const KEY_LENGTH_BYTES = 32;
const AES_KEY_LENGTH_BITS = 256;

const LEGACY_PBKDF2_ITERATIONS = 250000;

// OWASP recommended minimum parameters for Argon2id (19 MiB, 2 iterations, 1 lane)
const ARGON2ID_MEMORY_KIB = 19456;
const ARGON2ID_ITERATIONS = 2;
const ARGON2ID_PARALLELISM = 1;

export const V2_ARGON2ID_PREFIX = 'v2:argon2id:';
export const V2_KEY_PREFIX = 'v2:key:';

const V2_ARGON2ID_AAD = 'v2:argon2id';
const V2_KEY_AAD = 'v2:key';

const enc = new TextEncoder();
const dec = new TextDecoder();

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const padded = b64url
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(b64url.length / 4) * 4, '=');
  return base64ToBytes(padded);
}

function getLegacyPasswordKey(password: string): Promise<CryptoKey> {
  return window.crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
}

function deriveLegacyKey(
  passwordKey: CryptoKey,
  salt: Uint8Array<ArrayBuffer>,
  keyUsage: KeyUsage[]
): Promise<CryptoKey> {
  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: LEGACY_PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    passwordKey,
    { name: 'AES-GCM', length: AES_KEY_LENGTH_BITS },
    false,
    keyUsage
  );
}

async function deriveArgon2idKey(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  keyUsage: KeyUsage[]
): Promise<CryptoKey> {
  const { argon2id } = await import('hash-wasm');
  const rawKey = await argon2id({
    password: enc.encode(password),
    salt,
    parallelism: ARGON2ID_PARALLELISM,
    iterations: ARGON2ID_ITERATIONS,
    memorySize: ARGON2ID_MEMORY_KIB,
    hashLength: KEY_LENGTH_BYTES,
    outputType: 'binary'
  });

  return importAesKey(new Uint8Array(rawKey), keyUsage);
}

function importAesKey(
  rawKey: Uint8Array<ArrayBuffer>,
  keyUsage: KeyUsage[]
): Promise<CryptoKey> {
  if (rawKey.byteLength !== KEY_LENGTH_BYTES) {
    throw new Error('Invalid key length');
  }

  return window.crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'AES-GCM', length: AES_KEY_LENGTH_BITS },
    false,
    keyUsage
  );
}

/**
 * Generates a cryptographically secure 256-bit random key encoded as base64url.
 */
export function generateRandomKey(): string {
  const keyBytes = window.crypto.getRandomValues(
    new Uint8Array(KEY_LENGTH_BYTES)
  );
  return bytesToBase64Url(keyBytes);
}

/**
 * Encrypts data with a password using Argon2id (WASM) + AES-256-GCM (v2 default).
 */
export async function encryptData(
  secretData: string,
  password: string
): Promise<string> {
  const salt = window.crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const iv = window.crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const aesKey = await deriveArgon2idKey(password, salt, ['encrypt']);

  const encryptedContent = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: enc.encode(V2_ARGON2ID_AAD)
    },
    aesKey,
    enc.encode(secretData)
  );

  const encryptedContentArr = new Uint8Array(encryptedContent);
  const buff = new Uint8Array(
    salt.byteLength + iv.byteLength + encryptedContentArr.byteLength
  );
  buff.set(salt, 0);
  buff.set(iv, salt.byteLength);
  buff.set(encryptedContentArr, salt.byteLength + iv.byteLength);

  return `${V2_ARGON2ID_PREFIX}${bytesToBase64(buff)}`;
}

/**
 * Encrypts data with a freshly generated 256-bit random key using AES-256-GCM (v2 one-click default).
 */
export async function encryptDataWithRandomKey(
  secretData: string
): Promise<{ encrypted: string; key: string }> {
  const keyBytes = window.crypto.getRandomValues(
    new Uint8Array(KEY_LENGTH_BYTES)
  );
  const iv = window.crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const aesKey = await importAesKey(keyBytes, ['encrypt']);

  const encryptedContent = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: enc.encode(V2_KEY_AAD)
    },
    aesKey,
    enc.encode(secretData)
  );

  const encryptedContentArr = new Uint8Array(encryptedContent);
  const buff = new Uint8Array(iv.byteLength + encryptedContentArr.byteLength);
  buff.set(iv, 0);
  buff.set(encryptedContentArr, iv.byteLength);

  return {
    encrypted: `${V2_KEY_PREFIX}${bytesToBase64(buff)}`,
    key: bytesToBase64Url(keyBytes)
  };
}

/**
 * Legacy v1 encryption (PBKDF2-HMAC-SHA256 + AES-256-GCM).
 * Retained for backwards-compatibility testing; new secrets should use encryptData or encryptDataWithRandomKey.
 */
export async function encryptDataLegacy(
  secretData: string,
  password: string
): Promise<string> {
  const salt = window.crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const iv = window.crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const passwordKey = await getLegacyPasswordKey(password);
  const aesKey = await deriveLegacyKey(passwordKey, salt, ['encrypt']);
  const encryptedContent = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv
    },
    aesKey,
    enc.encode(secretData)
  );

  const encryptedContentArr = new Uint8Array(encryptedContent);
  const buff = new Uint8Array(
    salt.byteLength + iv.byteLength + encryptedContentArr.byteLength
  );
  buff.set(salt, 0);
  buff.set(iv, salt.byteLength);
  buff.set(encryptedContentArr, salt.byteLength + iv.byteLength);
  return bytesToBase64(buff);
}

/**
 * Decrypts v2 (Argon2id or 256-bit random key) and legacy v1 (PBKDF2) payloads automatically.
 */
export async function decryptData(
  encryptedData: string,
  passwordOrKey: string
): Promise<string> {
  if (encryptedData.startsWith(V2_KEY_PREFIX)) {
    const payload = encryptedData.slice(V2_KEY_PREFIX.length);
    const buff = base64ToBytes(payload);
    if (buff.byteLength <= IV_LENGTH) {
      throw new Error('Encrypted payload is too short');
    }

    const iv = buff.slice(0, IV_LENGTH);
    const data = buff.slice(IV_LENGTH);
    const keyBytes = base64UrlToBytes(passwordOrKey);
    const aesKey = await importAesKey(keyBytes, ['decrypt']);

    const decryptedContent = await window.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: enc.encode(V2_KEY_AAD)
      },
      aesKey,
      data
    );
    return dec.decode(decryptedContent);
  }

  if (encryptedData.startsWith(V2_ARGON2ID_PREFIX)) {
    const payload = encryptedData.slice(V2_ARGON2ID_PREFIX.length);
    const buff = base64ToBytes(payload);
    if (buff.byteLength <= SALT_LENGTH + IV_LENGTH) {
      throw new Error('Encrypted payload is too short');
    }

    const salt = buff.slice(0, SALT_LENGTH);
    const iv = buff.slice(SALT_LENGTH, SALT_LENGTH + IV_LENGTH);
    const data = buff.slice(SALT_LENGTH + IV_LENGTH);
    const aesKey = await deriveArgon2idKey(passwordOrKey, salt, ['decrypt']);

    const decryptedContent = await window.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: enc.encode(V2_ARGON2ID_AAD)
      },
      aesKey,
      data
    );
    return dec.decode(decryptedContent);
  }

  // Legacy v1 format: raw base64(salt[16] || iv[12] || ciphertext) using PBKDF2-SHA256
  const encryptedDataBuff = base64ToBytes(encryptedData);
  if (encryptedDataBuff.byteLength <= SALT_LENGTH + IV_LENGTH) {
    throw new Error('Encrypted payload is too short');
  }

  const salt = encryptedDataBuff.slice(0, SALT_LENGTH);
  const iv = encryptedDataBuff.slice(SALT_LENGTH, SALT_LENGTH + IV_LENGTH);
  const data = encryptedDataBuff.slice(SALT_LENGTH + IV_LENGTH);
  const passwordKey = await getLegacyPasswordKey(passwordOrKey);
  const aesKey = await deriveLegacyKey(passwordKey, salt, ['decrypt']);
  const decryptedContent = await window.crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv
    },
    aesKey,
    data
  );
  return dec.decode(decryptedContent);
}
