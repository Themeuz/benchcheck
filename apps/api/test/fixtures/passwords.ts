/*
 * Senhas INVENTADAS, usadas só em testes com banco em memória. Não pertencem a ninguém,
 * não abrem nada e nunca devem ser usadas como senha de verdade.
 *
 * O `pnpm check:secrets` libera o padrão "senha em texto" apenas em arquivos de teste
 * por causa delas; chaves e tokens continuam proibidos aqui também.
 */

/** Passa na política: quatro palavras sem ligação, número e símbolos. */
export const FAKE_STRONG_PASSWORD = 'Cavalo-Azul-Grampo-42';
/** Outra senha forte, para testar a troca. */
export const FAKE_STRONG_PASSWORD_2 = 'Lontra-Roxa-Piano-77';
/** Recusada: palavra fraca ("senha") com ano. */
export const FAKE_WEAK_PASSWORD = 'Senha@2026!!';
/** Recusada quando a conta se chama "Ana Souza": contém o sobrenome. */
export const FAKE_PASSWORD_WITH_SURNAME = 'Souza#Cavalo42';
/** Errada de propósito, para os testes de login recusado. */
export const FAKE_WRONG_PASSWORD = 'Errada-123-xxxxx';
