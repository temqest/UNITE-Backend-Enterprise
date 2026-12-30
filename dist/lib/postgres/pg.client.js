"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getPostgresPool = getPostgresPool;
exports.closePostgresPool = closePostgresPool;
const pg_1 = require("pg");
const database_config_1 = require("../../config/database.config");
let sharedPool = null;
function getPostgresPool() {
    if (sharedPool) {
        return sharedPool;
    }
    const config = (0, database_config_1.getDatabaseConfig)().awsPostgres;
    const ssl = config.ssl ? { rejectUnauthorized: false } : false;
    const poolConfig = config.connectionString
        ? {
            connectionString: config.connectionString,
            ssl,
            max: config.poolMax,
            idleTimeoutMillis: config.idleTimeoutMs,
            connectionTimeoutMillis: config.connectionTimeoutMs,
        }
        : {
            host: config.host,
            port: config.port,
            database: config.database,
            user: config.user,
            password: config.password,
            ssl,
            max: config.poolMax,
            idleTimeoutMillis: config.idleTimeoutMs,
            connectionTimeoutMillis: config.connectionTimeoutMs,
        };
    sharedPool = new pg_1.Pool(poolConfig);
    return sharedPool;
}
async function closePostgresPool() {
    if (sharedPool) {
        await sharedPool.end();
        sharedPool = null;
    }
}
