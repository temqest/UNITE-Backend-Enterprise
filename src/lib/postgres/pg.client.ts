import { Pool, type PoolConfig } from 'pg';
import { getDatabaseConfig } from '../../config/database.config';

let sharedPool: Pool | null = null;

export function getPostgresPool(): Pool {
  if (sharedPool) {
    return sharedPool;
  }

  const config = getDatabaseConfig().awsPostgres;
  const ssl = config.ssl ? { rejectUnauthorized: false } : false;

  const poolConfig: PoolConfig = config.connectionString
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

  sharedPool = new Pool(poolConfig);
  return sharedPool;
}

export async function closePostgresPool(): Promise<void> {
  if (sharedPool) {
    await sharedPool.end();
    sharedPool = null;
  }
}
