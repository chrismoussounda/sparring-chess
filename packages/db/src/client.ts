import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema/index.js';

export function createDb(url: string, options: { max?: number } = {}) {
  const client = postgres(url, { max: options.max ?? 10 });
  const db = drizzle(client, { schema, casing: 'snake_case' });
  const ping = async () => {
    await client`select 1`;
  };
  return { db, ping, close: () => client.end() };
}

export type Db = ReturnType<typeof createDb>['db'];
