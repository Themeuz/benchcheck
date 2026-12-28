import type { CurrentUserDto } from '@benchcheck/contracts';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../shared/lib/api';
import { isPasswordChangeRequired, safeNext, sessionRedirect } from './api';
import { passwordHints } from './passwordHints';

const me = (over: Partial<CurrentUserDto> = {}): CurrentUserDto => ({
  id: 'u1',
  name: 'Ana Souza',
  email: 'ana@empresa.com.br',
  role: 'junior',
  permissions: ['dashboard:view'],
  mustChangePassword: false,
  mode: 'account',
  features: { reportEmail: false },
  ...over,
});

const unauthenticated = new ApiError(401, 'UNAUTHENTICATED', 'Entre com seu e-mail e senha.');

describe('guarda de sessão', () => {
  it('sem sessão, manda para o login guardando onde a pessoa estava', () => {
    expect(sessionRedirect({ error: unauthenticated }, '/executions/abc?x=1')).toBe(
      '/login?next=%2Fexecutions%2Fabc%3Fx%3D1',
    );
  });

  it('com senha provisória, manda para a troca de senha', () => {
    expect(sessionRedirect({ me: me({ mustChangePassword: true }) }, '/')).toBe(
      '/account/password',
    );
  });

  it('com sessão válida ou no modo local, deixa ficar', () => {
    expect(sessionRedirect({ me: me() }, '/profiles')).toBeNull();
    expect(sessionRedirect({ me: me({ id: null, mode: 'local' }) }, '/')).toBeNull();
  });

  it('erro que não é de sessão não redireciona', () => {
    const offline = new ApiError(500, 'INTERNAL', 'Servidor fora do ar.');
    expect(sessionRedirect({ error: offline }, '/')).toBeNull();
  });

  it('reconhece o 403 de senha provisória e só ele', () => {
    const forced = new ApiError(403, 'FORBIDDEN', 'Troque a senha.', {
      reason: 'PASSWORD_CHANGE_REQUIRED',
    });
    expect(isPasswordChangeRequired(forced)).toBe(true);
    expect(isPasswordChangeRequired(new ApiError(403, 'FORBIDDEN', 'Sem permissão.'))).toBe(false);
  });
});

describe('destino depois do login', () => {
  it('aceita só caminhos internos', () => {
    expect(safeNext('/executions/1')).toBe('/executions/1');
    expect(safeNext(null)).toBe('/');
    expect(safeNext('https://site-falso.example')).toBe('/');
    expect(safeNext('//site-falso.example')).toBe('/');
    expect(safeNext('/\\site-falso.example')).toBe('/');
    expect(safeNext('javascript:alert(1)')).toBe('/');
  });
});

describe('dicas da nova senha', () => {
  const ok = (password: string) => passwordHints(password).map((h) => h.ok);

  it('marca cada requisito conforme a pessoa digita', () => {
    expect(ok('')).toEqual([false, false, false, false, false]);
    expect(ok('Cavalo-Azul-Grampo-42')).toEqual([true, true, true, true, true]);
    expect(ok('cavalo azul grampo')).toEqual([true, false, true, false, false]);
  });

  it('segue o servidor: espaço não conta como caractere especial', () => {
    expect(passwordHints('Cavalo Azul Grampo 42').at(-1)!.ok).toBe(false);
  });

  it('conta caracteres, não bytes, e respeita o teto de 128', () => {
    expect(passwordHints('Ônibus#Verde7').at(0)!.ok).toBe(true);
    expect(passwordHints(`A1-${'a'.repeat(126)}`).at(0)!.ok).toBe(false);
  });
});
