import { mkdirSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import * as schema from './schema';
import { WriteQueue } from './WriteQueue';

export type AppDatabase = LibSQLDatabase<typeof schema>;

const MIGRATIONS_FOLDER = resolve(dirname(fileURLToPath(import.meta.url)), '../../../drizzle');

/** Quanto uma conexão espera outro processo (seed, backup) liberar o arquivo. */
const BUSY_TIMEOUT_MS = 5000;

export interface DatabaseTarget {
  /**
   * `:memory:` (testes), caminho de arquivo (`data/benchcheck.db`), `file:...`
   * ou banco remoto do Turso (`libsql://...`).
   */
  url: string;
  /** Token do Turso. Só para banco remoto; vem do .env, nunca do código. */
  authToken?: string;
  /**
   * Aplica as migrations pendentes ao abrir (padrão). No Vercel fica desligado: elas rodam
   * uma vez no build (`pnpm db:migrate`), não em cada instância nova da função.
   */
  migrate?: boolean;
}

export interface DatabaseHandle {
  db: AppDatabase;
  /** Toda gravação passa por aqui (ver WriteQueue). */
  writes: WriteQueue;
  close(): void;
}

const isRemote = (url: string) => /^(libsql|https?|wss?):\/\//.test(url);

/** Caminho de arquivo vira `file:` absoluto; memória e remoto passam direto. */
export function resolveDatabaseUrl(url: string): string {
  if (url === ':memory:' || isRemote(url)) return url;
  const path = url.startsWith('file:') ? url.slice('file:'.length) : url;
  return `file:${isAbsolute(path) ? path : resolve(path)}`;
}

/**
 * Abre (ou cria) o banco e aplica as migrations pendentes.
 * O mesmo código atende o arquivo local e o Turso: só muda a URL.
 */
export async function openDatabase(target: DatabaseTarget | string): Promise<DatabaseHandle> {
  const {
    url,
    authToken,
    migrate: runMigrations = true,
  } = typeof target === 'string' ? { url: target } : target;
  const resolved = resolveDatabaseUrl(url);
  const local = resolved.startsWith('file:');

  if (local) {
    // Só o dono lê o banco.
    mkdirSync(dirname(resolved.slice('file:'.length)), { recursive: true, mode: 0o700 });
  }

  const client = createClient({
    url: resolved,
    authToken: isRemote(resolved) ? authToken : undefined,
    timeout: local ? BUSY_TIMEOUT_MS : undefined,
  });

  try {
    // WAL fica gravado no arquivo. Chaves estrangeiras já vêm ligadas em toda conexão do libSQL.
    if (local) await client.execute('PRAGMA journal_mode = WAL');
    const fk = await client.execute('PRAGMA foreign_keys');
    if (Number(fk.rows[0]?.[0]) !== 1) await client.execute('PRAGMA foreign_keys = ON');
    const db = drizzle(client, { schema });
    if (runMigrations) await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    return { db, writes: new WriteQueue(), close: () => client.close() };
  } catch (error) {
    client.close();
    throw error;
  }
}
