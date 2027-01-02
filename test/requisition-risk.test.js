const test = require('node:test');
const assert = require('node:assert/strict');

const {
  computeRequisitionRiskScore,
  hashOtpCode,
  hashRequesterIp,
  normalizeEmail,
  normalizePhone,
} = require('../dist/lib/security/requisition-risk');

test('normalizes phone and email consistently', () => {
  assert.equal(normalizePhone('+63 (917) 123-4567'), '+639171234567');
  assert.equal(normalizeEmail('  Donor@Example.COM '), 'donor@example.com');
});

test('hashes requester IP deterministically without returning raw IP', () => {
  const hashA = hashRequesterIp('203.0.113.10');
  const hashB = hashRequesterIp('203.0.113.10');
  const hashC = hashRequesterIp('203.0.113.11');
  assert.ok(hashA);
  assert.equal(hashA, hashB);
  assert.notEqual(hashA, hashC);
  assert.ok(!hashA.includes('203.0.113'));
  assert.equal(hashRequesterIp(''), null);
});

test('hashes OTP code consistently', () => {
  const h1 = hashOtpCode('123456');
  const h2 = hashOtpCode(' 123456 ');
  const h3 = hashOtpCode('654321');
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});

test('computes low risk score for verified account with proof and doctor order', () => {
  const res = computeRequisitionRiskScore({
    urgency: 'urgent',
    unitsRequested: 2,
    verificationStatus: 'verified_account',
    hasProofDocument: true,
    hasDoctorOrderOrPhysician: true,
    repeatContactCount7d: 0,
    repeatIpCount24h: 0,
    priorDeclinedCount30d: 0,
  });
  assert.equal(res.riskScore, 0);
  assert.deepEqual(res.riskFlags, []);
});

test('flags unverified high-volume STAT request with prior declined history and caps at 100', () => {
  const res = computeRequisitionRiskScore({
    urgency: 'stat',
    unitsRequested: 6,
    verificationStatus: 'unverified',
    hasProofDocument: false,
    hasDoctorOrderOrPhysician: false,
    repeatContactCount7d: 3,
    repeatIpCount24h: 2,
    priorDeclinedCount30d: 1,
  });
  assert.equal(res.riskScore, 100);
  assert.ok(res.riskFlags.includes('NO_PROOF_DOCUMENT'));
  assert.ok(res.riskFlags.includes('HIGH_UNIT_COUNT'));
  assert.ok(res.riskFlags.includes('STAT_UNVERIFIED'));
  assert.ok(res.riskFlags.includes('MISSING_DOCTOR_ORDER'));
  assert.ok(res.riskFlags.includes('REPEAT_CONTACT_7D'));
  assert.ok(res.riskFlags.includes('REPEAT_IP_24H'));
  assert.ok(res.riskFlags.includes('PRIOR_DECLINED'));
});
