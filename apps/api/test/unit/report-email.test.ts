import { describe, expect, it } from 'vitest';
import {
  assertAttachmentFits,
  assertReportCanBeEmailed,
  MAX_REPORT_ATTACHMENT_BYTES,
  normalizeRecipients,
  normalizeReportMessage,
  reportEmailSubject,
  reportFileName,
} from '../../src/domain';

describe('envio do relatório por e-mail', () => {
  it('só atendimento concluído ou cancelado, e fora da lixeira', () => {
    expect(() => assertReportCanBeEmailed('in_progress', false)).toThrow(/Conclua ou cancele/);
    expect(() => assertReportCanBeEmailed('completed', true)).toThrow(/Restaure/);
    expect(() => assertReportCanBeEmailed('completed', false)).not.toThrow();
    expect(() => assertReportCanBeEmailed('aborted', false)).not.toThrow();
  });

  it('destinatários: limpa, põe em minúsculas, tira repetidos e aceita qualquer domínio', () => {
    expect(
      normalizeRecipients([' TI@Cliente.com.br ', 'ti@cliente.com.br', 'ana@hinfoluz.com.br', '']),
    ).toEqual(['ti@cliente.com.br', 'ana@hinfoluz.com.br']);
  });

  it('recusa lista vazia, mais de 5 e endereço inválido', () => {
    expect(() => normalizeRecipients([' '])).toThrow(/ao menos um/);
    expect(() =>
      normalizeRecipients(['a', 'b', 'c', 'd', 'e', 'f'].map((n) => `${n}@x.com`)),
    ).toThrow(/no máximo 5/);
    for (const bad of [
      'sem-arroba',
      'a@sem-ponto',
      'Nome <a@b.com>',
      'a@b.com, c@d.com',
      'a b@c.com',
      'a@b.com\r\nBcc: x@y.com',
      `${'a'.repeat(250)}@b.com`,
    ])
      expect(() => normalizeRecipients([bad]), bad).toThrow(/inválido/);
  });

  it('mensagem: tira caracteres de controle, mantém quebras de linha e tem limite', () => {
    expect(normalizeReportMessage('  Olá,\r\nsegue o relatório.\u0007  ')).toBe(
      'Olá,\nsegue o relatório.',
    );
    expect(normalizeReportMessage(undefined)).toBe('');
    expect(() => normalizeReportMessage('x'.repeat(1001))).toThrow(/1000/);
  });

  it('PDF acima de 15 MB não vai por e-mail', () => {
    expect(() => assertAttachmentFits(MAX_REPORT_ATTACHMENT_BYTES)).not.toThrow();
    expect(() => assertAttachmentFits(MAX_REPORT_ATTACHMENT_BYTES + 1)).toThrow(/15 MB/);
  });

  it('nome do arquivo e assunto seguros', () => {
    expect(reportFileName('NB-010')).toBe('relatorio-NB-010.pdf');
    expect(reportFileName('São Paulo/01')).toBe('relatorio-Sao-Paulo-01.pdf');
    expect(reportFileName('///')).toBe('relatorio-atendimento.pdf');
    expect(reportEmailSubject('NB-010', 'Empresa\r\nBcc: x')).toBe(
      'Relatório de formatação: NB-010 (Empresa Bcc: x)',
    );
  });
});
