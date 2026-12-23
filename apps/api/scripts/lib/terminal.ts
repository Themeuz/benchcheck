/**
 * Perguntas no terminal para os scripts. Senhas e tokens usam HiddenInput: nada aparece na
 * tela e nada é aceito por argumento, variável de ambiente ou pipe (ficaria no histórico).
 */
import { createInterface } from 'node:readline/promises';

export function requireInteractiveTerminal(): void {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error(
      'Rode este comando num terminal interativo. Senhas e tokens não são aceitos por pipe.',
    );
    process.exit(1);
  }
}

export async function ask(question: string): Promise<string> {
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
export class HiddenInput {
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

/** Endereço e token do Turso, perguntados na hora (o token sem aparecer na tela). */
export async function askRemoteDatabase(): Promise<{ url: string; authToken: string }> {
  const url = await ask('Endereço do banco no Turso (libsql://...): ');
  if (!/^(libsql|https):\/\//.test(url)) {
    console.error('O endereço precisa começar com libsql:// ou https://.');
    process.exit(1);
  }
  const hidden = new HiddenInput();
  try {
    const authToken = await hidden.ask('Token do Turso (não aparece na tela): ');
    if (!authToken) {
      console.error('Token vazio.');
      process.exit(1);
    }
    return { url, authToken };
  } finally {
    hidden.close();
  }
}
