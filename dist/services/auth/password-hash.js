"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hashPassword = hashPassword;
exports.verifyPassword = verifyPassword;
const crypto_1 = require("crypto");
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
function hashPassword(password) {
    const salt = (0, crypto_1.randomBytes)(SALT_LENGTH).toString('hex');
    const derived = (0, crypto_1.scryptSync)(password, salt, KEY_LENGTH).toString('hex');
    return `scrypt$${salt}$${derived}`;
}
function verifyPassword(password, storedHash) {
    if (!storedHash || typeof storedHash !== 'string') {
        return false;
    }
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') {
        return false;
    }
    const [, salt, originalHex] = parts;
    if (!salt || !originalHex) {
        return false;
    }
    const original = Buffer.from(originalHex, 'hex');
    const candidate = (0, crypto_1.scryptSync)(password, salt, original.length);
    if (original.length !== candidate.length) {
        return false;
    }
    return (0, crypto_1.timingSafeEqual)(original, candidate);
}
