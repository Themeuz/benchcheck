/**
 * Backup consistente do banco local com `VACUUM INTO` (seguro com o servidor rodando:
 * o SQLite copia um retrato fiel do banco num único passo). Os arquivos vão para `backups/`
 * (ignorado pelo Git), só com permissão do dono. Os segredos continuam cifrados.
 * No Turso, use os backups do próprio serviço.
 */
import { chmodSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@libsql/client';
import { loadConfig, REPO_ROOT } from '../src/infrastructure/config/config';
import { resolveDatabaseUrl } from '../src/infrastructure/persistence/database';

const config = loadConfig();
const url = resolveDatabaseUrl(config.databaseUrl);
if (!url.startsWith('file:')) {
  console.error('Este comando faz backup só do banco local. No Turso, use os backups do serviço.');
  process.exit(1);
}
const source = url.slice('file:'.length);
if (!existsSync(source)) {
  console.error(`Banco não encontrado em ${source}.`);
  process.exit(1);
}

const dir = resolve(REPO_ROOT, 'backups');
mkdirSync(dir, { recursive: true, mode: 0o700 }); // só o dono lê os backups
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const target = resolve(dir, `benchcheck-${stamp}.db`);

const client = createClient({ url, timeout: 5000 });
try {
  await client.execute({ sql: 'VACUUM INTO ?', args: [target] });
} finally {
  client.close();
}
chmodSync(target, 0o600);

console.log(`✔ Backup criado: ${target}`);
console.log('  Lembre-se: a restauração exige a mesma MASTER_KEY do .env.');
