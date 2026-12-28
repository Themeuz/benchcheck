/**
 * Troca da MASTER_KEY sem deixar o sistema ilegível em nenhum momento.
 *
 *   pnpm key:rotate              começa a troca: gera a chave nova, grava no .env (a atual vira
 *                                MASTER_KEY_PREVIOUS) e recifra o banco local. Se a troca já
 *                                começou, só recifra o que faltar.
 *   pnpm key:rotate --remote     recifra o banco do Turso com as chaves do .env (endereço e token
 *                                perguntados, sem eco). Rode depois de pôr as duas chaves no Vercel.
 *   pnpm key:rotate --finish     confere o banco local só com a chave nova e tira a
 *                                MASTER_KEY_PREVIOUS do .env.
 *
 * Nenhuma chave é mostrada na tela. Cada passo pode ser repetido sem estragar nada: a recifragem
 * é uma transação única, conferida antes de confirmar. Passo a passo em docs/deploy.md.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { createClient } from '@libsql/client';
import { ENV_FILE, loadConfig, REPO_ROOT } from '../src/infrastructure/config/config';
import { finishKeyRotation, startKeyRotation } from '../src/infrastructure/config/envFile';
import { AesGcmSecretCipher } from '../src/infrastructure/crypto/AesGcmSecretCipher';
import { openDatabase, resolveDatabaseUrl } from '../src/infrastructure/persistence/database';
import { rotateSecrets } from '../src/infrastructure/persistence/rotateSecrets';
import { ask, askRemoteDatabase, requireInteractiveTerminal } from './lib/terminal';

requireInteractiveTerminal();
const remote = process.argv.includes('--remote');
const finish = process.argv.includes('--finish');
if (remote && finish) {
  console.error('Use --remote ou --finish, não os dois juntos.');
  process.exit(1);
}

const config = loadConfig();
const rotating = config.masterKeyPrevious.length > 0;

/** Grava o .env por arquivo temporário e renomeia: nunca fica um .env pela metade. */
function writeEnv(text: string): void {
  const temp = `${ENV_FILE}.tmp`;
  writeFileSync(temp, text, { mode: 0o600 });
  renameSync(temp, ENV_FILE);
  chmodSync(ENV_FILE, 0o600);
}

function localDatabasePath(): string {
  const url = resolveDatabaseUrl(config.databaseUrl);
  if (!url.startsWith('file:')) {
    console.error('DATABASE_URL aponta para o Turso. Use `pnpm key:rotate --remote` para ele.');
    process.exit(1);
  }
  const path = url.slice('file:'.length);
  if (!existsSync(path)) {
    console.error(`Banco local não encontrado em ${path}.`);
    process.exit(1);
  }
  return path;
}

async function rotateIn(target: { url: string; authToken?: string }, migrate: boolean) {
  const handle = await openDatabase({ ...target, migrate });
  try {
    const result = await rotateSecrets(handle, AesGcmSecretCipher.fromConfig(config));
    console.log(
      `✔ ${result.rotated} segredo(s) recifrado(s) com a chave nova; ${result.alreadyCurrent} já estavam nela.`,
    );
    return result;
  } catch (error) {
    console.error(
      `✖ Nada foi alterado no banco: ${error instanceof Error ? error.message : error}`,
    );
    process.exit(1);
  } finally {
    handle.close();
  }
}

if (finish) {
  if (!rotating) {
    console.error('Não há troca em andamento (MASTER_KEY_PREVIOUS vazia no .env).');
    process.exit(1);
  }
  localDatabasePath();
  console.log('Antes de terminar: o banco de produção já foi recifrado com `--remote`, o Vercel');
  console.log(
    'já tem só a chave nova e o site foi conferido? Depois disto a chave antiga sai do .env.',
  );
  if ((await ask('Digite SIM para terminar: ')) !== 'SIM') {
    console.log('Cancelado. Nada foi alterado.');
    process.exit(0);
  }
  // Só a chave nova: se algum segredo ainda dependesse da antiga, a conferência falha aqui.
  const handle = await openDatabase({ url: config.databaseUrl, migrate: true });
  try {
    await rotateSecrets(handle, new AesGcmSecretCipher(config.masterKey));
  } catch (error) {
    console.error(
      `✖ O banco local ainda depende da chave antiga: ${error instanceof Error ? error.message : error}`,
    );
    console.error('  Rode `pnpm key:rotate` e tente de novo. O .env não foi alterado.');
    process.exit(1);
  } finally {
    handle.close();
  }
  writeEnv(finishKeyRotation(readFileSync(ENV_FILE, 'utf8')));
  console.log('✔ Troca concluída: MASTER_KEY_PREVIOUS saiu do .env.');
  console.log('  Apague também MASTER_KEY_PREVIOUS nas variáveis do Vercel e faça um novo deploy.');
  console.log('  Guarde a chave antiga no cofre enquanto existirem backups feitos antes da troca.');
  process.exit(0);
}

if (remote) {
  if (!rotating) {
    console.error('Nenhuma troca em andamento. Rode antes `pnpm key:rotate` (sem opções).');
    process.exit(1);
  }
  console.log('Recifrar o banco do Turso com a chave nova.');
  console.log(
    'Antes: o Vercel precisa ter MASTER_KEY (nova) e MASTER_KEY_PREVIOUS (antiga), com deploy feito,',
  );
  console.log('e você deve ter um backup recente (`pnpm db:backup --remote`).\n');
  const target = await askRemoteDatabase();
  await rotateIn(target, false);
  console.log('\nPróximo passo: confira o login e um perfil com segredo no site.');
  console.log('Depois rode `pnpm key:rotate --finish`.');
  process.exit(0);
}

// Sem opções: começa a troca (ou continua uma já começada) no banco local.
const path = localDatabasePath();
if (!rotating) {
  console.log(
    'Trocar a MASTER_KEY: gera uma chave nova e recifra todos os segredos do banco local.',
  );
  console.log('A chave atual fica no .env como MASTER_KEY_PREVIOUS até você terminar a troca.');
  console.log('Backups antigos só abrem com a chave antiga: guarde-a no cofre de senhas.\n');
  if ((await ask('Digite TROCAR para continuar: ')) !== 'TROCAR') {
    console.log('Cancelado. Nada foi alterado.');
    process.exit(0);
  }
  // Backup antes de mexer, com a chave antiga (VACUUM INTO é seguro com o servidor rodando).
  const dir = resolve(REPO_ROOT, 'backups');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backup = resolve(dir, `benchcheck-antes-da-troca-${stamp}.db`);
  const client = createClient({ url: `file:${path}`, timeout: 5000 });
  try {
    await client.execute({ sql: 'VACUUM INTO ?', args: [backup] });
  } finally {
    client.close();
  }
  chmodSync(backup, 0o600);
  console.log(`✔ Backup antes da troca: ${backup}`);

  // A chave nova vai para o .env antes de recifrar: se algo falhar, as duas chaves já estão lá
  // e basta rodar o comando de novo.
  const next = AesGcmSecretCipher.generateKey();
  writeEnv(startKeyRotation(readFileSync(ENV_FILE, 'utf8'), next));
  console.log('✔ Chave nova gravada no .env (a anterior virou MASTER_KEY_PREVIOUS).');
  // O processo já leu o .env antigo (process.loadEnvFile não sobrescreve): relê o arquivo novo.
  Object.assign(
    config,
    loadConfig({ ...process.env, ...parseEnv(readFileSync(ENV_FILE, 'utf8')) }),
  );
} else {
  console.log('Troca já em andamento: recifrando o que ainda estiver na chave antiga.');
}
await rotateIn({ url: config.databaseUrl, authToken: config.databaseAuthToken }, true);

console.log('\nPróximos passos (docs/deploy.md):');
console.log(
  '  1. No Vercel, defina MASTER_KEY com o valor novo e MASTER_KEY_PREVIOUS com o antigo,',
);
console.log('     copiando os dois do .env, e faça um novo deploy.');
console.log('  2. `pnpm key:rotate --remote` para recifrar o banco do Turso.');
console.log('  3. Confira o site e rode `pnpm key:rotate --finish`.');
