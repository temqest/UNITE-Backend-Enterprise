"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PostgresWaitlistRepository = void 0;
const pg_client_1 = require("../../lib/postgres/pg.client");
class PostgresWaitlistRepository {
    async insert(input) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const result = await pool.query(`INSERT INTO public.waitlist (email, source) VALUES ($1, $2) RETURNING id, created_at`, [input.email, input.source]);
            const row = result.rows[0];
            return {
                status: 'created',
                record: {
                    id: String(row.id),
                    created_at: row.created_at,
                },
            };
        }
        catch (error) {
            if (error?.code === '23505') {
                return { status: 'duplicate' };
            }
            return {
                status: 'error',
                message: 'Failed to insert waitlist record',
                details: error,
            };
        }
    }
}
exports.PostgresWaitlistRepository = PostgresWaitlistRepository;
