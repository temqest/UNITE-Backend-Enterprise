process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-unit-tests-123456';

require('ts-node/register/transpile-only');

const test = require('node:test');
const assert = require('node:assert/strict');

const { hashPassword, verifyPassword } = require('../src/services/auth/password-hash.ts');
const {
  signAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  hashRefreshToken,
} = require('../src/services/auth/jwt.service.ts');
const { getDatabaseConfig } = require('../src/config/database.config.ts');

test('Password hashing uses scrypt with random salt and verifies accurately', () => {
  const hash1 = hashPassword('StrongPass123!');
  const hash2 = hashPassword('StrongPass123!');

  assert.notEqual(hash1, hash2);
  assert.ok(hash1.startsWith('scrypt$'));
  assert.equal(verifyPassword('StrongPass123!', hash1), true);
  assert.equal(verifyPassword('WrongPass123!', hash1), false);
  assert.equal(verifyPassword('StrongPass123!', null), false);
});

test('HS256 JWT signs, verifies, and rejects tampered tokens', () => {
  const token = signAccessToken(
    {
      sub: 'user-uuid-1',
      email: 'donor@example.com',
      role: { type: 'donor', permissions: [] },
      org_id: 'org-uuid-1',
    },
    300
  );

  const payload = verifyAccessToken(token);
  assert.ok(payload);
  assert.equal(payload.sub, 'user-uuid-1');
  assert.equal(payload.email, 'donor@example.com');

  const tampered = `${token.slice(0, -2)}xx`;
  assert.equal(verifyAccessToken(tampered), null);
});

test('Refresh token hashing is deterministic SHA-256 hex', () => {
  const token = generateRefreshToken();
  assert.ok(token.length >= 40);
  const h1 = hashRefreshToken(token);
  const h2 = hashRefreshToken(token);
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);
});

test('EMAIL_VERIFICATION_MODE defaults to silent_approve and toggles to otp', () => {
  const prev = process.env.EMAIL_VERIFICATION_MODE;
  try {
    delete process.env.EMAIL_VERIFICATION_MODE;
    assert.equal(getDatabaseConfig().emailVerificationMode, 'silent_approve');

    process.env.EMAIL_VERIFICATION_MODE = 'otp';
    assert.equal(getDatabaseConfig().emailVerificationMode, 'otp');
  } finally {
    if (prev === undefined) delete process.env.EMAIL_VERIFICATION_MODE;
    else process.env.EMAIL_VERIFICATION_MODE = prev;
  }
});
