/**
 * Backup consistente do SQLite (API de backup online do SQLite — seguro com o servidor rodando).
 * Os arquivos vão para `backups/` (ignorado pelo Git). Os segredos continuam cifrados.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { loadConfig, REPO_ROOT } from '../src/infrastructure/config/config';

const config = loadConfig();
if (!existsSync(config.databasePath)) {
  console.error(`Banco não encontrado em ${config.databasePath}.`);
  process.exit(1);
}

const dir = resolve(REPO_ROOT, 'backups');
mkdirSync(dir, { recursive: true, mode: 0o700 }); // só o dono lê os backups
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const target = resolve(dir, `benchcheck-${stamp}.db`);

const db = new Database(config.databasePath, { readonly: true });
await db.backup(target);
db.close();

console.log(`✔ Backup criado: ${target}`);
console.log('  Lembre-se: a restauração exige a mesma MASTER_KEY do .env.');
