import { describe, expect, it } from 'vitest';
import { canEmailReport, parseRecipients, recipientsProblem } from './reportEmail';

describe('envio do relatório por e-mail (tela)', () => {
  it('lê vírgula, ponto e vírgula, espaço e linha, sem repetir', () => {
    expect(
      parseRecipients(' ti@cliente.com.br; TI@cliente.com.br,\ngerente@cliente.com.br  '),
    ).toEqual(['ti@cliente.com.br', 'gerente@cliente.com.br']);
    expect(parseRecipients('   ')).toEqual([]);
  });

  it('avisa lista vazia, mais de 5 e endereço inválido', () => {
    expect(recipientsProblem([])).toMatch(/ao menos um/);
    expect(recipientsProblem(['a', 'b', 'c', 'd', 'e', 'f'].map((n) => `${n}@x.com`))).toMatch(
      /no máximo 5/,
    );
    expect(recipientsProblem(['ti@cliente.com.br', 'sem-arroba'])).toBe(
      'E-mail inválido: sem-arroba',
    );
    expect(recipientsProblem(['ti@cliente.com.br'])).toBeNull();
  });

  it('só para atendimento finalizado, fora da lixeira e com o serviço ligado', () => {
    const done = { status: 'completed', deletedAt: null };
    expect(canEmailReport(done, true)).toBe(true);
    expect(canEmailReport({ status: 'aborted', deletedAt: null }, true)).toBe(true);
    expect(canEmailReport(done, false)).toBe(false);
    expect(canEmailReport({ status: 'in_progress', deletedAt: null }, true)).toBe(false);
    expect(canEmailReport({ status: 'completed', deletedAt: '2026-12-28T10:00:00Z' }, true)).toBe(
      false,
    );
  });
});
