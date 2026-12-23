/**
 * Dicas mostradas enquanto a pessoa digita a senha nova. Espelham as regras básicas de
 * domain/access/PasswordPolicy.ts; a decisão final é sempre do servidor, que também recusa
 * palavras fracas e senhas com o nome ou o e-mail.
 */
export interface PasswordHint {
  label: string;
  ok: boolean;
}

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

export function passwordHints(password: string): PasswordHint[] {
  const length = [...password].length;
  return [
    {
      label: `De ${PASSWORD_MIN} a ${PASSWORD_MAX} caracteres`,
      ok: length >= PASSWORD_MIN && length <= PASSWORD_MAX,
    },
    { label: 'Uma letra maiúscula', ok: /\p{Lu}/u.test(password) },
    { label: 'Uma letra minúscula', ok: /\p{Ll}/u.test(password) },
    { label: 'Um número', ok: /\p{N}/u.test(password) },
    { label: 'Um caractere especial, como - # ou !', ok: /[^\p{L}\p{N}\s]/u.test(password) },
  ];
}
