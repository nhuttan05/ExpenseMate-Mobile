import fs from 'node:fs/promises';
import path from 'node:path';
import { Pool, QueryResult, QueryResultRow } from 'pg';
import { config } from './config';

const isLocalDb =
  config.DATABASE_URL.includes('localhost') ||
  config.DATABASE_URL.includes('127.0.0.1') ||
  config.DATABASE_URL.includes('@postgres:') ||
  config.DATABASE_URL.includes('sslmode=disable');

export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  ...(isLocalDb ? {} : { ssl: { rejectUnauthorized: false } }),
});

export const query = <T extends QueryResultRow = QueryResultRow>(
  text: string,
  values?: unknown[]
): Promise<QueryResult<T>> => pool.query<T>(text, values);

export const initializeDatabase = async (): Promise<void> => {
  const schemaPath = path.resolve(__dirname, '../db/schema.sql');
  const schema = await fs.readFile(schemaPath, 'utf8');
  await pool.query(schema);
};
