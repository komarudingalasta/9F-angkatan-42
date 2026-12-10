import pg from 'pg';
import { databaseConfig } from './config.mjs';

let pool;
export function database() {
  if (!pool) {
    pool = new pg.Pool(databaseConfig(process.env.DATABASE_URL));
    pool.on('error', () => console.error('V25 idle database connection failed'));
  }
  return pool;
}
