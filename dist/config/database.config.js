"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getDatabaseConfig = getDatabaseConfig;
function readEnv(name) {
    const val = process.env[name];
    return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
}
function readInt(name, fallback) {
    const raw = readEnv(name);
    if (!raw)
        return fallback;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
function getDatabaseConfig() {
    const rawDbProvider = (readEnv('DB_PROVIDER') ?? 'supabase').toLowerCase();
    const provider = rawDbProvider === 'aws_postgres' || rawDbProvider === 'aws' || rawDbProvider === 'postgres'
        ? 'aws_postgres'
        : 'supabase';
    const rawAuthProvider = (readEnv('AUTH_PROVIDER') ?? (provider === 'aws_postgres' ? 'aws_cognito' : 'supabase')).toLowerCase();
    const authProvider = rawAuthProvider === 'aws_cognito' || rawAuthProvider === 'cognito'
        ? 'aws_cognito'
        : rawAuthProvider === 'local_jwt' || rawAuthProvider === 'jwt'
            ? 'local_jwt'
            : 'supabase';
    const sslMode = (readEnv('PGSSLMODE') ?? 'require').toLowerCase();
    const rawVerificationMode = (readEnv('EMAIL_VERIFICATION_MODE') ?? 'silent_approve').toLowerCase();
    const emailVerificationMode = rawVerificationMode === 'otp' ? 'otp' : 'silent_approve';
    return {
        provider,
        authProvider,
        emailVerificationMode,
        awsPostgres: {
            connectionString: readEnv('DATABASE_URL') ?? readEnv('AWS_RDS_DATABASE_URL'),
            host: readEnv('PGHOST') ?? readEnv('AWS_RDS_HOST'),
            port: readInt('PGPORT', 5432),
            database: readEnv('PGDATABASE') ?? readEnv('AWS_RDS_DATABASE'),
            user: readEnv('PGUSER') ?? readEnv('AWS_RDS_USER'),
            password: readEnv('PGPASSWORD') ?? readEnv('AWS_RDS_PASSWORD'),
            ssl: sslMode !== 'disable',
            poolMax: readInt('DB_POOL_MAX', 10),
            idleTimeoutMs: readInt('DB_IDLE_TIMEOUT_MS', 30000),
            connectionTimeoutMs: readInt('DB_CONNECTION_TIMEOUT_MS', 5000),
        },
        supabase: {
            url: readEnv('SUPABASE_URL'),
            hasServiceRoleKey: Boolean(readEnv('SUPABASE_SERVICE_ROLE_KEY') ??
                readEnv('SUPABSE_SERVICE_ROLE_KEY') ??
                readEnv('SUPABASE_SECRET_KEY')),
        },
    };
}
