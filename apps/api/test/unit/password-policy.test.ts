import { describe, expect, it } from 'vitest';
import { PASSWORD_MAX_LENGTH, validatePassword } from '../../src/domain';

const ok = (password: string, ctx = {}) => expect(validatePassword(password, ctx)).toEqual([]);
const fails = (password: string, fragment: RegExp, ctx = {}) =>
  expect(validatePassword(password, ctx).join(' ')).toMatch(fragment);

describe('validatePassword', () => {
  it('aceita senha forte com maiúscula, minúscula, número e especial', () => {
    ok('Cavalo-Azul-Grampo-42');
    ok('Ônibus#Verde7Pato'); // acentos contam como letra
    ok('frase com espaços Ok 9!');
  });

  it('exige de 12 a 128 caracteres, contando acentos como um', () => {
    fails('Ab1!efgh', /pelo menos 12/);
    ok('Áéíóú#1234Xy'.replace('1234', '9183'));
    fails(`A1!${'x'.repeat(PASSWORD_MAX_LENGTH)}`, /no máximo 128/);
  });

  it('exige cada tipo de caractere', () => {
    fails('cavalo-azul-42!', /maiúscula/);
    fails('CAVALO-AZUL-42!', /minúscula/);
    fails('Cavalo-Azul-Grampo!', /número/);
    fails('CavaloAzulGrampo42', /especial/);
  });

  it('recusa espaço nas pontas, caractere de controle e repetição longa', () => {
    fails(' Cavalo-Azul-42', /espaço/);
    fails('Cavalo-Azul-42\u0007', /inválidos/);
    fails('Cavalo-Azuuuul-42', /4 vezes/);
  });

  it('recusa senhas óbvias mesmo com números e símbolos em volta', () => {
    fails('Senha@20262026', /fácil de adivinhar/);
    fails('P@ssword123456!', /fácil de adivinhar/);
    fails('S3nh@20262026', /fácil de adivinhar/);
    fails('Adm1n1str@d0r#99', /fácil de adivinhar/);
    fails('Password123456!', /fácil de adivinhar/);
    fails('Hinfoluz#2026!!', /fácil de adivinhar/);
    fails('1234Cavalo-Azul!', /fácil de adivinhar/);
  });

  it('recusa senha com o próprio e-mail ou nome, ignorando acentos e maiúsculas', () => {
    const ctx = { email: 'joao.silva@hinfoluz.com.br', name: 'João da Silva' };
    fails('Joao.Silva#2026x', /e-mail/, ctx);
    fails('Cavalo#SILVA2026', /nome/, ctx);
    ok('Cavalo-Azul-Grampo-42', ctx);
  });

  it('palavras curtas do nome (até 2 letras) não bloqueiam a senha', () => {
    ok('Cavalo-da-Serra-42', { name: 'Ana da Silva' });
  });
});
