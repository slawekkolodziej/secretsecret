import { describe, it, expect } from 'vitest';
import {
  encryptData,
  encryptDataWithRandomKey,
  encryptDataLegacy,
  generateRandomKey,
  decryptData,
  V2_ARGON2ID_PREFIX,
  V2_KEY_PREFIX
} from './browserCrypto';

describe('browserCrypto', () => {
  describe('encryptData (v2 Argon2id)', () => {
    it('should encrypt data and return v2:argon2id prefixed base64 string', async () => {
      const secretData = 'test secret';
      const password = 'test password';

      const result = await encryptData(secretData, password);

      expect(result).toBeDefined();
      expect(typeof result).toBe('string');
      expect(result.startsWith(V2_ARGON2ID_PREFIX)).toBe(true);
      const payload = result.slice(V2_ARGON2ID_PREFIX.length);
      expect(payload).toMatch(/^[A-Za-z0-9+/]*={0,2}$/);
    });

    it('should handle empty string', async () => {
      const result = await encryptData('', 'password');

      expect(result.startsWith(V2_ARGON2ID_PREFIX)).toBe(true);
      const payload = result.slice(V2_ARGON2ID_PREFIX.length);
      expect(payload).toMatch(/^[A-Za-z0-9+/]*={0,2}$/);
    });

    it('should handle special characters and unicode', async () => {
      const specialChars = '!@#$%^&*(){}[]|\\:";\'<>?,./ 中文 🎉';
      const result = await encryptData(specialChars, 'password');

      expect(result.startsWith(V2_ARGON2ID_PREFIX)).toBe(true);
      const decrypted = await decryptData(result, 'password');
      expect(decrypted).toBe(specialChars);
    });

    it('should handle long strings', async () => {
      const longString = 'a'.repeat(10000);
      const result = await encryptData(longString, 'password');

      expect(result.startsWith(V2_ARGON2ID_PREFIX)).toBe(true);
      const decrypted = await decryptData(result, 'password');
      expect(decrypted).toBe(longString);
    });

    it('should produce different results for same data (due to random salt/IV)', async () => {
      const data = 'same data';
      const password = 'same password';

      const result1 = await encryptData(data, password);
      const result2 = await encryptData(data, password);

      expect(result1).not.toBe(result2);
    });

    it('should produce different results for different passwords', async () => {
      const data = 'same data';

      const result1 = await encryptData(data, 'password1');
      const result2 = await encryptData(data, 'password2');

      expect(result1).not.toBe(result2);
    });
  });

  describe('encryptDataWithRandomKey (v2 256-bit key)', () => {
    it('should generate a 256-bit base64url key (43 chars)', () => {
      const key = generateRandomKey();
      expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });

    it('should encrypt and decrypt data using a 256-bit random key', async () => {
      const originalData = 'one-click post-quantum secret 🔐';
      const { encrypted, key } = await encryptDataWithRandomKey(originalData);

      expect(encrypted.startsWith(V2_KEY_PREFIX)).toBe(true);
      expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);

      const decrypted = await decryptData(encrypted, key);
      expect(decrypted).toBe(originalData);
    });

    it('should fail decryption with wrong random key', async () => {
      const { encrypted } = await encryptDataWithRandomKey('secret');
      const wrongKey = generateRandomKey();

      await expect(decryptData(encrypted, wrongKey)).rejects.toThrow();
    });

    it('should fail decryption with invalid key length', async () => {
      const { encrypted } = await encryptDataWithRandomKey('secret');

      await expect(decryptData(encrypted, 'too-short')).rejects.toThrow();
    });

    it('should fail decryption when payload is tampered with', async () => {
      const { encrypted, key } = await encryptDataWithRandomKey('secret');
      const tampered =
        encrypted.slice(0, -1) + (encrypted.endsWith('A') ? 'B' : 'A');

      await expect(decryptData(tampered, key)).rejects.toThrow();
    });

    it('should reject short v2:key payloads', async () => {
      const key = generateRandomKey();
      await expect(
        decryptData(`${V2_KEY_PREFIX}c2hvcnQ=`, key)
      ).rejects.toThrow();
    });
  });

  describe('legacy v1 PBKDF2 backwards compatibility', () => {
    it('should decrypt legacy v1 PBKDF2 encrypted data without version prefix', async () => {
      const originalData = 'legacy secret created before v2';
      const password = 'legacy-password';

      const legacyEncrypted = await encryptDataLegacy(originalData, password);
      expect(legacyEncrypted).toMatch(/^[A-Za-z0-9+/]*={0,2}$/);
      expect(legacyEncrypted.includes(':')).toBe(false);

      const decrypted = await decryptData(legacyEncrypted, password);
      expect(decrypted).toBe(originalData);
    });

    it('should fail legacy v1 decryption with wrong password', async () => {
      const legacyEncrypted = await encryptDataLegacy('legacy secret', 'right');
      await expect(decryptData(legacyEncrypted, 'wrong')).rejects.toThrow();
    });
  });

  describe('decryptData', () => {
    it('should decrypt previously encrypted data', async () => {
      const originalData = 'test secret data';
      const password = 'test password';

      const encrypted = await encryptData(originalData, password);
      const decrypted = await decryptData(encrypted, password);

      expect(decrypted).toBe(originalData);
    });

    it('should handle empty string decryption', async () => {
      const originalData = '';
      const password = 'password';

      const encrypted = await encryptData(originalData, password);
      const decrypted = await decryptData(encrypted, password);

      expect(decrypted).toBe(originalData);
    });

    it('should handle unicode characters', async () => {
      const originalData = 'Hello 世界 🌍 Привет мир';
      const password = 'unicode-password';

      const encrypted = await encryptData(originalData, password);
      const decrypted = await decryptData(encrypted, password);

      expect(decrypted).toBe(originalData);
    });

    it('should handle large data decryption', async () => {
      const originalData = 'Large data: ' + 'x'.repeat(5000);
      const password = 'large-data-password';

      const encrypted = await encryptData(originalData, password);
      const decrypted = await decryptData(encrypted, password);

      expect(decrypted).toBe(originalData);
    });

    it('should fail with wrong password', async () => {
      const originalData = 'secret data';
      const correctPassword = 'correct-password';
      const wrongPassword = 'wrong-password';

      const encrypted = await encryptData(originalData, correctPassword);

      await expect(decryptData(encrypted, wrongPassword)).rejects.toThrow();
    });

    it('should fail with malformed encrypted data', async () => {
      const invalidData = 'not-valid-encrypted-data';
      const password = 'password';

      await expect(decryptData(invalidData, password)).rejects.toThrow();
    });

    it('should fail with insufficient data length', async () => {
      const shortData = 'c2hvcnQ='; // base64 for "short" - too short for salt+iv+data
      const password = 'password';

      await expect(decryptData(shortData, password)).rejects.toThrow();
      await expect(
        decryptData(`${V2_ARGON2ID_PREFIX}${shortData}`, password)
      ).rejects.toThrow();
    });
  });

  describe('round-trip encryption/decryption', () => {
    const testCases = [
      { name: 'simple text', data: 'Hello World!' },
      { name: 'empty string', data: '' },
      { name: 'numbers and symbols', data: '1234567890!@#$%^&*()' },
      { name: 'unicode characters', data: 'こんにちは 🌍 Привет' },
      {
        name: 'JSON data',
        data: JSON.stringify({ user: 'test', data: [1, 2, 3] })
      },
      { name: 'multiline text', data: 'Line 1\nLine 2\nLine 3\n' },
      {
        name: 'whitespace variations',
        data: '  \t\n  spaces and tabs  \n\t  '
      },
      { name: 'long text', data: 'Lorem ipsum '.repeat(1000) }
    ];

    testCases.forEach(({ name, data }) => {
      it(`should handle ${name}`, async () => {
        const password = `password-for-${name}`;

        const encrypted = await encryptData(data, password);
        const decrypted = await decryptData(encrypted, password);

        expect(decrypted).toBe(data);
      });
    });
  });

  describe('password variations', () => {
    const passwords = [
      'simple',
      'Complex123!',
      '中文密码',
      '🔐🔑',
      'very-long-password-with-many-characters-' + 'x'.repeat(100),
      'password with spaces',
      'special!@#$%^&*()characters'
    ];

    passwords.forEach((password) => {
      it(`should work with password: "${password.substring(0, 20)}${password.length > 20 ? '...' : ''}"`, async () => {
        const data = 'test data';

        const encrypted = await encryptData(data, password);
        const decrypted = await decryptData(encrypted, password);

        expect(decrypted).toBe(data);
      });
    });

    it('should reject empty password', async () => {
      await expect(encryptData('test data', '')).rejects.toThrow();
    });
  });

  describe('data format validation', () => {
    it('should produce encrypted data with expected v2 structure', async () => {
      const data = 'test';
      const password = 'password';

      const encrypted = await encryptData(data, password);
      expect(encrypted.startsWith(V2_ARGON2ID_PREFIX)).toBe(true);

      const payload = encrypted.slice(V2_ARGON2ID_PREFIX.length);
      const decoded = atob(payload);
      const bytes = new Uint8Array(decoded.length);
      for (let i = 0; i < decoded.length; i++) {
        bytes[i] = decoded.charCodeAt(i);
      }

      // Should have at least salt(16) + iv(12) + ciphertext + GCM tag(16)
      expect(bytes.length).toBeGreaterThanOrEqual(44);

      const salt = bytes.slice(0, 16);
      const iv = bytes.slice(16, 28);
      const encryptedContent = bytes.slice(28);

      expect(salt.length).toBe(16);
      expect(iv.length).toBe(12);
      expect(encryptedContent.length).toBeGreaterThan(0);
    });

    it('should produce different salts and IVs for each encryption', async () => {
      const data = 'same data';
      const password = 'same password';

      const encrypted1 = await encryptData(data, password);
      const encrypted2 = await encryptData(data, password);

      const decoded1 = atob(encrypted1.slice(V2_ARGON2ID_PREFIX.length));
      const decoded2 = atob(encrypted2.slice(V2_ARGON2ID_PREFIX.length));

      const bytes1 = new Uint8Array(decoded1.length);
      const bytes2 = new Uint8Array(decoded2.length);

      for (let i = 0; i < decoded1.length; i++) {
        bytes1[i] = decoded1.charCodeAt(i);
      }
      for (let i = 0; i < decoded2.length; i++) {
        bytes2[i] = decoded2.charCodeAt(i);
      }

      const salt1 = bytes1.slice(0, 16);
      const salt2 = bytes2.slice(0, 16);
      expect(Array.from(salt1)).not.toEqual(Array.from(salt2));

      const iv1 = bytes1.slice(16, 28);
      const iv2 = bytes2.slice(16, 28);
      expect(Array.from(iv1)).not.toEqual(Array.from(iv2));
    });
  });

  describe('crypto algorithm validation', () => {
    it('should use strong cryptographic parameters', async () => {
      const data = 'test data';
      const password = 'test password';

      const encrypted = await encryptData(data, password);
      const decrypted = await decryptData(encrypted, password);

      expect(decrypted).toBe(data);
      expect(encrypted).not.toContain(data);
      expect(encrypted).not.toContain(password);
    });

    it('should be resistant to tampering', async () => {
      const data = 'sensitive data';
      const password = 'password';

      const encrypted = await encryptData(data, password);

      // Tamper with last character
      let tamperedData =
        encrypted.slice(0, -1) + (encrypted.endsWith('X') ? 'Y' : 'X');
      await expect(decryptData(tamperedData, password)).rejects.toThrow();

      // Tamper with a character in the middle of the payload
      const payloadStart = V2_ARGON2ID_PREFIX.length;
      const mid =
        payloadStart + Math.floor((encrypted.length - payloadStart) / 2);
      const replacement = encrypted[mid] === 'Y' ? 'Z' : 'Y';
      tamperedData =
        encrypted.slice(0, mid) + replacement + encrypted.slice(mid + 1);
      await expect(decryptData(tamperedData, password)).rejects.toThrow();
    });
  });

  describe('edge cases', () => {
    it('should handle very short passwords', async () => {
      const data = 'test';
      const password = 'x';

      const encrypted = await encryptData(data, password);
      const decrypted = await decryptData(encrypted, password);

      expect(decrypted).toBe(data);
    });

    it('should handle data with null bytes', async () => {
      const data = 'test\x00data\x00with\x00nulls';
      const password = 'password';

      const encrypted = await encryptData(data, password);
      const decrypted = await decryptData(encrypted, password);

      expect(decrypted).toBe(data);
    });

    it('should handle data that looks like base64', async () => {
      const data = 'VGhpcyBsb29rcyBsaWtlIGJhc2U2NCBidXQgaXNudA==';
      const password = 'password';

      const encrypted = await encryptData(data, password);
      const decrypted = await decryptData(encrypted, password);

      expect(decrypted).toBe(data);
    });
  });
});
