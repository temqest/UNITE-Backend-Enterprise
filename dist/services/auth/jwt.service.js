"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.signAccessToken = signAccessToken;
exports.verifyAccessToken = verifyAccessToken;
exports.generateRefreshToken = generateRefreshToken;
exports.hashRefreshToken = hashRefreshToken;
const crypto_1 = require("crypto");
let ephemeralDevSecret = null;
function getJwtSecret() {
    const envSecret = process.env.JWT_SECRET?.trim();
    if (envSecret && envSecret.length >= 16) {
        return envSecret;
    }
    if (process.env.NODE_ENV === 'production') {
        throw new Error('[auth] JWT_SECRET (min 16 chars) is required in production for local_jwt auth.');
    }
    if (!ephemeralDevSecret) {
        ephemeralDevSecret = (0, crypto_1.randomBytes)(32).toString('hex');
        console.warn('[auth] JWT_SECRET is not set; using ephemeral dev secret for this process.');
    }
    return ephemeralDevSecret;
}
function base64UrlEncode(value) {
    return Buffer.from(value)
        .toString('base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');
}
function base64UrlDecode(value) {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    return Buffer.from(`${padded}${'='.repeat(padLen)}`, 'base64');
}
function signAccessToken(input, ttlSeconds = 60 * 60) {
    const now = Math.floor(Date.now() / 1000);
    const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = base64UrlEncode(JSON.stringify({
        ...input,
        iat: now,
        exp: now + ttlSeconds,
    }));
    const signingInput = `${header}.${payload}`;
    const signature = (0, crypto_1.createHmac)('sha256', getJwtSecret()).update(signingInput).digest();
    return `${signingInput}.${base64UrlEncode(signature)}`;
}
function verifyAccessToken(token) {
    try {
        const parts = token.split('.');
        if (parts.length !== 3) {
            return null;
        }
        const [headerB64, payloadB64, sigB64] = parts;
        const signingInput = `${headerB64}.${payloadB64}`;
        const expectedSig = (0, crypto_1.createHmac)('sha256', getJwtSecret()).update(signingInput).digest();
        const providedSig = base64UrlDecode(sigB64);
        if (expectedSig.length !== providedSig.length) {
            return null;
        }
        if (!(0, crypto_1.timingSafeEqual)(expectedSig, providedSig)) {
            return null;
        }
        const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
        const now = Math.floor(Date.now() / 1000);
        if (!payload.sub || typeof payload.exp !== 'number' || payload.exp <= now) {
            return null;
        }
        return payload;
    }
    catch {
        return null;
    }
}
function generateRefreshToken() {
    return (0, crypto_1.randomBytes)(48).toString('base64url');
}
function hashRefreshToken(token) {
    return (0, crypto_1.createHash)('sha256').update(token).digest('hex');
}
