"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LocalPostgresAuthIdentityProvider = void 0;
const crypto_1 = require("crypto");
const pg_client_1 = require("../../lib/postgres/pg.client");
class LocalPostgresAuthIdentityProvider {
    async createPendingUser() {
        // Passwords for facility applicants are verified & activated upon admin review.
        return { ok: true, authUserId: (0, crypto_1.randomUUID)() };
    }
    async confirmUserEmail(authUserId) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            await pool.query(`UPDATE public.users SET email_verified_at = NOW(), is_active = true WHERE auth_id = $1`, [authUserId]);
            return { ok: true };
        }
        catch (error) {
            return { ok: false, error };
        }
    }
    async deleteUser(authUserId) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            await pool.query(`DELETE FROM public.users WHERE auth_id = $1`, [authUserId]);
            return { ok: true };
        }
        catch (error) {
            return { ok: false, error };
        }
    }
}
exports.LocalPostgresAuthIdentityProvider = LocalPostgresAuthIdentityProvider;
