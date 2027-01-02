import crypto from 'crypto';
import type { RequisitionUrgency, VerificationStatus } from '../../models/requisitions/types';

export type RequisitionRiskFlag =
  | 'NO_PROOF_DOCUMENT'
  | 'HIGH_UNIT_COUNT'
  | 'STAT_UNVERIFIED'
  | 'REPEAT_CONTACT_7D'
  | 'REPEAT_IP_24H'
  | 'PRIOR_DECLINED'
  | 'MISSING_DOCTOR_ORDER';

export function hashRequesterIp(rawIp: string | undefined | null): string | null {
  const cleaned = (rawIp || '').trim();
  if (!cleaned) return null;
  const salt = (process.env.IP_HASH_SALT || process.env.JWT_SECRET || 'unite-req-salt').trim();
  return crypto.createHash('sha256').update(`${salt}:${cleaned}`).digest('hex');
}

export function normalizePhone(raw: string | undefined | null): string {
  return (raw || '').replace(/[^\d+]/g, '').trim();
}

export function normalizeEmail(raw: string | undefined | null): string {
  return (raw || '').trim().toLowerCase();
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtpCode(code: string): string {
  const salt = (process.env.OTP_HASH_SALT || process.env.JWT_SECRET || 'unite-otp-salt').trim();
  return crypto.createHash('sha256').update(`${salt}:${code.trim()}`).digest('hex');
}

export function isRequisitionOtpRequired(): boolean {
  return (process.env.REQUIRE_REQUISITION_OTP || '').trim().toLowerCase() === 'true';
}

export interface RiskScoreInput {
  urgency: RequisitionUrgency;
  unitsRequested: number;
  verificationStatus: VerificationStatus;
  hasProofDocument: boolean;
  hasDoctorOrderOrPhysician: boolean;
  repeatContactCount7d: number;
  repeatIpCount24h: number;
  priorDeclinedCount30d: number;
}

export function computeRequisitionRiskScore(input: RiskScoreInput): {
  riskScore: number;
  riskFlags: RequisitionRiskFlag[];
} {
  let score = 0;
  const flags: RequisitionRiskFlag[] = [];

  if (!input.hasProofDocument) {
    score += 25;
    flags.push('NO_PROOF_DOCUMENT');
  }

  if (input.unitsRequested >= 5) {
    score += 20;
    flags.push('HIGH_UNIT_COUNT');
  }

  if (
    input.urgency === 'stat' &&
    input.verificationStatus !== 'verified_account' &&
    input.verificationStatus !== 'verified_otp' &&
    input.verificationStatus !== 'staff_verified'
  ) {
    score += 20;
    flags.push('STAT_UNVERIFIED');
  }

  if (!input.hasDoctorOrderOrPhysician) {
    score += 15;
    flags.push('MISSING_DOCTOR_ORDER');
  }

  if (input.repeatContactCount7d >= 2) {
    score += 25;
    flags.push('REPEAT_CONTACT_7D');
  }

  if (input.repeatIpCount24h >= 2) {
    score += 15;
    flags.push('REPEAT_IP_24H');
  }

  if (input.priorDeclinedCount30d >= 1) {
    score += 30;
    flags.push('PRIOR_DECLINED');
  }

  return {
    riskScore: Math.min(100, score),
    riskFlags: flags,
  };
}
