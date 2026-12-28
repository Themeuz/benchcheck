/**
 * Recupera o acesso de uma conta quando a senha foi perdida (inclusive a do administrador).
 *
 *   pnpm user:reset-password            banco local
 *   pnpm user:reset-password --remote   banco do Turso (produção)
 *
 * Pergunta o e-mail da conta e a NOVA senha, digitada sem aparecer na tela e nunca aceita por
 * argumento, variável de ambiente ou pipe. A senha antiga deixa de valer, o bloqueio por
 * tentativas é zerado e todas as sessões da conta são encerradas. Fica registrado na
 * auditoria como feito pelo terminal. Não existe rota HTTP para isto: só quem controla o
 * banco (e, no Turso, tem o token) consegue redefinir uma senha.
 */
import { createContainer } from '../src/container';
import { DomainError } from '../src/domain';
import { loadConfig } from '../src/infrastructure/config/config';
import { AesGcmSecretCipher } from '../src/infrastructure/crypto/AesGcmSecretCipher';
import { openDatabase } from '../src/infrastructure/persistence/database';
import { systemClock, uuidGenerator } from '../src/infrastructure/system';
import { ask, askRemoteDatabase, HiddenInput, requireInteractiveTerminal } from './lib/terminal';

requireInteractiveTerminal();
const remote = process.argv.includes('--remote');

const config = loadConfig();
const target = remote
  ? await askRemoteDatabase()
  : { url: config.databaseUrl, authToken: config.databaseAuthToken };
// No Turso as migrations rodam no deploy, não aqui.
const { db, writes, close } = await openDatabase({ ...target, migrate: !remote });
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
  console.log('Recuperar a senha de uma conta do BenchCheck\n');
  const email = await ask('E-mail da conta: ');

  let password = '';
  const hidden = new HiddenInput();
  try {
    for (;;) {
      password = await hidden.ask('Nova senha (não aparece na tela): ');
      if ((await hidden.ask('Repita a nova senha: ')) !== password) {
        process.stdout.write('  • As senhas não conferem. Tente de novo.\r\n');
        continue;
      }
      try {
        const account = await c.users.recoverPassword.execute({ email, password });
        password = '';
        console.log(`\n✔ Senha de ${account.name} <${account.email}> redefinida.`);
        console.log(
          '  A senha anterior deixou de valer e todas as sessões da conta foram encerradas.',
        );
        break;
      } catch (error) {
        // Senha fora da política: mostra o que falta e pergunta de novo. Os demais erros sobem.
        if (error instanceof DomainError && error.code === 'VALIDATION') {
          const issues =
            (error.details as { issues?: { message: string }[] } | undefined)?.issues ?? [];
          process.stdout.write(issues.map((i) => `  • ${i.message}`).join('\r\n') + '\r\n');
          continue;
        }
        throw error;
      }
    }
  } finally {
    hidden.close();
  }
} catch (error) {
  if (error instanceof DomainError) {
    console.error(`\n✖ ${error.message}`);
    process.exitCode = 1;
  } else throw error;
} finally {
  close();
}
