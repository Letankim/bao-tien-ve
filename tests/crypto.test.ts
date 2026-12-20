import { describe, expect, it } from 'vitest';
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  timingSafeEqual,
  verifyPassword,
} from '../src/lib/crypto';

describe('Web Crypto utilities', () => {
  it('hashes and verifies passwords with PBKDF2', async () => {
    const hash = await hashPassword('MatKhauManh123!');
    expect(hash.startsWith('pbkdf2:100000:')).toBe(true);
    expect(await verifyPassword('MatKhauManh123!', hash)).toBe(true);
    expect(await verifyPassword('SaiMatKhau', hash)).toBe(false);
  });

  it('encrypts and decrypts secrets with AES-256-GCM using unique IVs', async () => {
    const masterKey = 'super-secret-master-key-at-least-32-chars';
    const token = 'bot_token_123456:ABCDEF';
    const enc1 = await encryptSecret(token, masterKey);
    const enc2 = await encryptSecret(token, masterKey);

    expect(enc1).not.toBe(enc2);
    expect(await decryptSecret(enc1, masterKey)).toBe(token);
    expect(await decryptSecret(enc2, masterKey)).toBe(token);
    await expect(decryptSecret(enc1, 'wrong-master-key')).rejects.toThrow();
  });

  it('compares strings in constant time', () => {
    expect(timingSafeEqual('abc123', 'abc123')).toBe(true);
    expect(timingSafeEqual('abc123', 'abc124')).toBe(false);
    expect(timingSafeEqual('abc', 'abcd')).toBe(false);
  });
});
