import { validatePassword } from './PasswordPolicy';

/** Fonte de aleatoriedade injetada: devolve um inteiro em [0, max). Em produção, CSPRNG. */
export type RandomInt = (max: number) => number;

export const TEMPORARY_PASSWORD_LENGTH = 16;

// Sem caracteres parecidos (0/O, 1/l/I) para o administrador repassar sem erro.
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SPECIAL = '!@#$%&*+-=?';
const ALL = UPPER + LOWER + DIGITS + SPECIAL;

const pick = (chars: string, random: RandomInt) => chars[random(chars.length)]!;

/**
 * Senha provisória gerada pelo sistema ao criar a conta ou redefinir a senha.
 * Tem um caractere de cada tipo e sempre passa na política; a pessoa troca no primeiro login.
 */
export function generateTemporaryPassword(random: RandomInt): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    const chars = [
      pick(UPPER, random),
      pick(LOWER, random),
      pick(DIGITS, random),
      pick(SPECIAL, random),
    ];
    while (chars.length < TEMPORARY_PASSWORD_LENGTH) chars.push(pick(ALL, random));
    // Embaralha (Fisher-Yates) para o tipo de cada posição não ser previsível.
    for (let i = chars.length - 1; i > 0; i--) {
      const j = random(i + 1);
      [chars[i], chars[j]] = [chars[j]!, chars[i]!];
    }
    const password = chars.join('');
    if (validatePassword(password).length === 0) return password;
  }
  throw new Error('Fonte de aleatoriedade inválida para gerar senha provisória.');
}
