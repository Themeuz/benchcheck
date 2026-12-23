/**
 * Cria o primeiro administrador do BenchCheck.
 *
 *   pnpm user:create-admin
 *
 * Pede nome, e-mail e senha no terminal. A senha é digitada sem aparecer na tela e nunca
 * é aceita por argumento, variável de ambiente ou pipe (ficaria no histórico do shell).
 * Só funciona enquanto não houver administrador ativo. Para criar no Turso (produção):
 *
 *   pnpm user:create-admin --remote
 *
 * O endereço e o token do Turso são perguntados na hora; o token não aparece na tela.
 */
import { createContainer } from '../src/container';
import { DomainError, validatePassword } from '../src/domain';
import { loadConfig } from '../src/infrastructure/config/config';
import { AesGcmSecretCipher } from '../src/infrastructure/crypto/AesGcmSecretCipher';
import { openDatabase } from '../src/infrastructure/persistence/database';
import { systemClock, uuidGenerator } from '../src/infrastructure/system';
import { ask, askRemoteDatabase, HiddenInput, requireInteractiveTerminal } from './lib/terminal';

requireInteractiveTerminal();
// Com --remote, cria o administrador direto no Turso (endereço e token perguntados na hora).
const remote = process.argv.includes('--remote');

const config = loadConfig();
if (config.allowedEmailDomains.length === 0) {
  console.error(
    'Preencha ALLOWED_EMAIL_DOMAINS no .env com os domínios da empresa, por exemplo:\n' +
      '  ALLOWED_EMAIL_DOMAINS=empresa.com.br,outra.com.br',
  );
  process.exit(1);
}

const target = remote
  ? await askRemoteDatabase()
  : { url: config.databaseUrl, authToken: config.databaseAuthToken };
const { db, writes, close } = await openDatabase(target);
const c = createContainer({
  db,
  writes,
  cipher: new AesGcmSecretCipher(config.masterKey),
  clock: systemClock,
  ids: uuidGenerator,
  settings: { technicianName: config.technicianName },
  auth: { allowedEmailDomains: config.allowedEmailDomains },
});

try {
  console.log('Primeiro administrador do BenchCheck');
  console.log(`E-mails aceitos: ${config.allowedEmailDomains.map((d) => `@${d}`).join(', ')}\n`);
  const name = await ask('Nome: ');
  const email = await ask('E-mail: ');

  let password = '';
  const hidden = new HiddenInput();
  try {
    for (;;) {
      password = await hidden.ask('Senha (não aparece na tela): ');
      const issues = validatePassword(password, { email, name });
      if (issues.length) {
        process.stdout.write(issues.map((i) => `  • ${i}`).join('\r\n') + '\r\n');
        continue;
      }
      if ((await hidden.ask('Repita a senha: ')) !== password) {
        process.stdout.write('  • As senhas não conferem. Tente de novo.\r\n');
        continue;
      }
      break;
    }
  } finally {
    hidden.close();
  }

  const admin = await c.users.createFirstAdmin.execute({ name, email, password });
  password = '';
  console.log(`\n✔ Administrador criado: ${admin.name} <${admin.email}>`);
  console.log('  Guarde a senha num cofre de senhas. Ela não fica gravada em lugar nenhum.');
} catch (error) {
  if (error instanceof DomainError) {
    console.error(`\n✖ ${error.message}`);
    process.exitCode = 1;
  } else throw error;
} finally {
  close();
}
