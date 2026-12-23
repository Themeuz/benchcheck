/**
 * Backup do banco num arquivo em `backups/` (ignorado pelo Git), só com permissão do dono.
 * Os segredos continuam cifrados: restaurar exige a mesma MASTER_KEY.
 *
 *   pnpm db:backup            banco local, com `VACUUM INTO` (seguro com o servidor rodando)
 *   pnpm db:backup --remote   banco do Turso; endereço e tokens perguntados na hora
 *
 * No modo remoto, com o token do Vercel Blob as fotos vêm junto e o arquivo fica completo.
 */
import { chmodSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@libsql/client';
import { loadConfig, REPO_ROOT } from '../src/infrastructure/config/config';
import { copyDatabase } from '../src/infrastructure/persistence/copyDatabase';
import { openDatabase, resolveDatabaseUrl } from '../src/infrastructure/persistence/database';
import { VercelBlobEvidenceStore } from '../src/infrastructure/storage/VercelBlobEvidenceStore';
import { askRemoteDatabase, HiddenInput, requireInteractiveTerminal } from './lib/terminal';

const dir = resolve(REPO_ROOT, 'backups');
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

if (process.argv.includes('--remote')) {
  requireInteractiveTerminal();
  const remote = await askRemoteDatabase();
  const hidden = new HiddenInput();
  let blobToken = '';
  try {
    blobToken = await hidden.ask(
      'Token do Vercel Blob para trazer as fotos (Enter para pular; não aparece na tela): ',
    );
  } finally {
    hidden.close();
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = resolve(dir, `benchcheck-turso-${stamp}.db`);
  // Só leitura no Turso: sem migrations no banco de produção.
  const source = await openDatabase({ ...remote, migrate: false });
  const target = await openDatabase(file);
  try {
    const store = blobToken ? new VercelBlobEvidenceStore(blobToken) : null;
    const result = await copyDatabase(source, target, {
      readStoredEvidence: store ? (key) => store.get(key) : undefined,
      onProgress: (table, copied) => process.stdout.write(`\r  ${table}: ${copied}   `),
    });
    process.stdout.write('\n');
    if (!store) console.log('  Fotos do Vercel Blob não incluídas (sem token).');
    else if (result.photosNotInlined > 0)
      console.log(`  ${result.photosNotInlined} foto(s) não encontrada(s) no Vercel Blob.`);
  } finally {
    target.close();
    source.close();
  }
  chmodSync(file, 0o600);
  console.log(`✔ Backup do Turso criado: ${file}`);
  console.log('  Lembre-se: a restauração exige a mesma MASTER_KEY.');
  process.exit(0);
}

const config = loadConfig();
const url = resolveDatabaseUrl(config.databaseUrl);
if (!url.startsWith('file:')) {
  console.error(
    'DATABASE_URL aponta para o Turso. Para backup dele, use `pnpm db:backup --remote`.',
  );
  process.exit(1);
}
const source = url.slice('file:'.length);
if (!existsSync(source)) {
  console.error(`Banco não encontrado em ${source}.`);
  process.exit(1);
}

mkdirSync(dir, { recursive: true, mode: 0o700 }); // só o dono lê os backups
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
