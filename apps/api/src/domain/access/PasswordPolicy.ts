/**
 * Política de senha. Valida a senha em texto antes do hash; o domínio nunca guarda a senha.
 * Conta caracteres por ponto de código, então acentos e emoji contam como um caractere.
 */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

/**
 * Palavras que, sozinhas ou com números e símbolos em volta, formam senhas fáceis de adivinhar.
 * Inclui o nome do sistema e das empresas que o usam.
 */
const WEAK_WORDS = [
  'password',
  'passw0rd',
  'senha',
  'minhasenha',
  'qwerty',
  'qwertyuiop',
  'asdfgh',
  'abcdef',
  'abc',
  'admin',
  'administrador',
  'root',
  'user',
  'usuario',
  'welcome',
  'bemvindo',
  'letmein',
  'iloveyou',
  'teamo',
  'mudar',
  'mudarsenha',
  'trocar',
  'trocarsenha',
  'teste',
  'test',
  'brasil',
  'benchcheck',
  'hinfoluz',
  'evolua',
  'suporte',
  'tecnico',
];

export interface PasswordContext {
  /** E-mail da conta: a senha não pode conter a parte antes do @. */
  email?: string;
  /** Nome da pessoa: a senha não pode conter nenhuma palavra do nome com 3+ letras. */
  name?: string;
}

/** Tira acentos e deixa minúsculo, para comparar "Mário" com "mario". */
const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Desfaz trocas comuns de letra por número ou símbolo ("P@ssw0rd" vira "password"). */
const LEET: Record<string, string> = {
  '@': 'a',
  '4': 'a',
  '3': 'e',
  '1': 'i',
  '!': 'i',
  '0': 'o',
  $: 's',
  '5': 's',
  '7': 't',
};
const unleet = (value: string) => value.replace(/[@4310!$57]/g, (c) => LEET[c] ?? c);
const letters = (value: string) => value.replace(/[^\p{L}]/gu, '');

/** Formas da senha para comparar com a lista de palavras fracas. */
function weakCandidates(folded: string): string[] {
  // Núcleo sem os números e símbolos que costumam vir no fim ("senha" + "@2026!").
  const core = folded
    .replace(/[^\p{L}\p{N}@$]+$/u, '')
    .replace(/\d+$/, '')
    .replace(/^\d+/, '');
  return [letters(folded), letters(unleet(core))];
}

/** Devolve as regras que a senha não cumpre (vazio = senha aceita). */
export function validatePassword(password: string, context: PasswordContext = {}): string[] {
  const issues: string[] = [];
  const length = [...password].length;

  if (length < PASSWORD_MIN_LENGTH)
    issues.push(`Use pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`);
  if (length > PASSWORD_MAX_LENGTH) issues.push(`Use no máximo ${PASSWORD_MAX_LENGTH} caracteres.`);
  if (!/\p{Lu}/u.test(password)) issues.push('Inclua ao menos uma letra maiúscula.');
  if (!/\p{Ll}/u.test(password)) issues.push('Inclua ao menos uma letra minúscula.');
  if (!/\p{N}/u.test(password)) issues.push('Inclua ao menos um número.');
  if (!/[^\p{L}\p{N}\s]/u.test(password))
    issues.push('Inclua ao menos um caractere especial, como ! @ # ou %.');
  if (password !== password.trim()) issues.push('Não comece nem termine a senha com espaço.');
  if (/\p{Cc}/u.test(password)) issues.push('A senha tem caracteres inválidos.');
  if (/(.)\1{3,}/u.test(password)) issues.push('Não repita o mesmo caractere 4 vezes seguidas.');

  const folded = fold(password);
  if (
    weakCandidates(folded).some((w) => WEAK_WORDS.includes(w)) ||
    /^(0123|1234|2345|3456|4567|5678|6789)/.test(folded)
  )
    issues.push('Essa senha é fácil de adivinhar. Misture palavras que não tenham ligação.');

  const local = context.email ? fold(context.email.split('@')[0] ?? '') : '';
  if (local.length >= 3 && folded.includes(local))
    issues.push('A senha não pode conter o seu e-mail.');

  const nameParts = context.name ? fold(context.name).split(/[^\p{L}]+/u) : [];
  if (nameParts.some((part) => part.length >= 3 && folded.includes(part)))
    issues.push('A senha não pode conter o seu nome.');

  return issues;
}
