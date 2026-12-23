/**
 * Cria o primeiro administrador do BenchCheck.
 *
 *   pnpm user:create-admin
 *
 * Pede nome, e-mail e senha no terminal. A senha é digitada sem aparecer na tela e nunca
 * é aceita por argumento, variável de ambiente ou pipe (ficaria no histórico do shell).
 * Só funciona enquanto não houver administrador ativo. Funciona igual contra o Turso:
 * basta DATABASE_URL e TURSO_AUTH_TOKEN no .env.
 */
import { createInterface } from 'node:readline/promises';
import { createContainer } from '../src/container';
import { DomainError, validatePassword } from '../src/domain';
import { loadConfig } from '../src/infrastructure/config/config';
import { AesGcmSecretCipher } from '../src/infrastructure/crypto/AesGcmSecretCipher';
import { openDatabase } from '../src/infrastructure/persistence/database';
import { systemClock, uuidGenerator } from '../src/infrastructure/system';

if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error('Rode este comando num terminal interativo. A senha não é aceita por pipe.');
  process.exit(1);
}

async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

/**
 * Entrada sem eco para a fase de senha. O terminal fica em modo bruto do começo ao fim
 * dessa fase (tentativas e confirmação), então não existe intervalo em que o que for
 * digitado ou colado adiantado apareça na tela. Linhas adiantadas ficam na fila.
 * Backspace apaga, Ctrl+C cancela.
 */
class HiddenInput {
  private current = '';
  private lastWasCR = false;
  private readonly lines: string[] = [];
  private waiter: ((line: string) => void) | null = null;

  constructor() {
    process.stdin.setRawMode(true);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', this.onData);
    process.stdin.resume();
  }

  ask(question: string): Promise<string> {
    process.stdout.write(question);
    return new Promise((resolve) => {
      this.waiter = (line) => {
        process.stdout.write('\n');
        resolve(line);
      };
      this.flush();
    });
  }

  close(): void {
    process.stdin.off('data', this.onData);
    process.stdin.setRawMode(false);
    process.stdin.pause();
    this.current = '';
    this.lines.length = 0;
  }

  private readonly onData = (chunk: string) => {
    for (const ch of chunk) {
      if (ch === '\u0003') {
        this.close();
        process.stdout.write('\nCancelado.\n');
        process.exit(130);
      }
      if (ch === '\n' && this.lastWasCR) {
        this.lastWasCR = false; // \r\n conta como um Enter só
        continue;
      }
      this.lastWasCR = ch === '\r';
      if (ch === '\r' || ch === '\n') {
        this.lines.push(this.current);
        this.current = '';
      } else if (ch === '\u007f' || ch === '\b') {
        this.current = [...this.current].slice(0, -1).join('');
      } else if (ch >= ' ') {
        this.current += ch;
      }
    }
    this.flush();
  };

  private flush(): void {
    if (this.waiter && this.lines.length > 0) {
      const deliver = this.waiter;
      this.waiter = null;
      deliver(this.lines.shift()!);
    }
  }
}

const config = loadConfig();
if (config.allowedEmailDomains.length === 0) {
  console.error(
    'Preencha ALLOWED_EMAIL_DOMAINS no .env com os domínios da empresa, por exemplo:\n' +
      '  ALLOWED_EMAIL_DOMAINS=empresa.com.br,outra.com.br',
  );
  process.exit(1);
}

const { db, writes, close } = await openDatabase({
  url: config.databaseUrl,
  authToken: config.databaseAuthToken,
});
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
