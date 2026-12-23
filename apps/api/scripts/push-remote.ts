/**
 * Envia o banco local (data/benchcheck.db) para um banco novo e vazio no Turso.
 *
 *   pnpm db:push-remote
 *
 * O endereço e o token do Turso são perguntados na hora (o token não aparece na tela).
 * Recusa se o banco do Turso já tiver dados. Os segredos vão cifrados: o Vercel precisa da
 * mesma MASTER_KEY do seu .env. Fotos que estão no banco local continuam no banco.
 */
import { loadConfig } from '../src/infrastructure/config/config';
import { copyDatabase, countRows } from '../src/infrastructure/persistence/copyDatabase';
import { openDatabase, resolveDatabaseUrl } from '../src/infrastructure/persistence/database';
import { ask, askRemoteDatabase, requireInteractiveTerminal } from './lib/terminal';

requireInteractiveTerminal();
const config = loadConfig();
if (!resolveDatabaseUrl(config.databaseUrl).startsWith('file:')) {
  console.error('A origem precisa ser o banco local. Tire DATABASE_URL do .env antes de rodar.');
  process.exit(1);
}

const source = await openDatabase(config.databaseUrl);
try {
  const total = await countRows(source);
  console.log(`Banco local: ${total} linhas em ${config.databaseUrl}\n`);
  const remote = await askRemoteDatabase();
  const target = await openDatabase(remote);
  try {
    if ((await countRows(target)) > 0) {
      console.error('\n✖ O banco do Turso já tem dados. Nada foi enviado.');
      process.exitCode = 1;
    } else {
      const answer = await ask('\nDigite ENVIAR para copiar o banco local para o Turso: ');
      if (answer !== 'ENVIAR') {
        console.log('Cancelado. Nada foi enviado.');
      } else {
        const result = await copyDatabase(source, target, {
          onProgress: (table, copied) => process.stdout.write(`\r  ${table}: ${copied}   `),
        });
        process.stdout.write('\n');
        for (const [table, n] of Object.entries(result.rows)) console.log(`  ${table}: ${n}`);
        console.log('\n✔ Banco enviado ao Turso.');
        console.log(
          '  No Vercel, use a MESMA MASTER_KEY do seu .env, senão os segredos não abrem.',
        );
      }
    }
  } finally {
    target.close();
  }
} finally {
  source.close();
}
