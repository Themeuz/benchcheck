import { describe, expect, it } from 'vitest';
import { ExecutionLog } from '../../src/domain';
import { PdfReportRenderer } from '../../src/infrastructure/reports/PdfReportRenderer';
import { item, snapshotOf, windowsContent } from '../fixtures';
import { FAKE_WEBP, imageCount, pageCount, pdfText, TINY_JPEG, TINY_PNG } from '../pdfText';

const now = new Date('2026-12-28T13:15:00Z');
const SECRET = 'S3nh@!'; // variável secreta adminPassword de windowsContent()

function execution(extraTitle = 'Senha do admin: {{adminPassword}} no domínio {{domain}}') {
  const base = windowsContent();
  const content = {
    ...base,
    categories: base.categories.map((c, index) =>
      index === 0
        ? { ...c, items: [...c.items, item({ id: 'secret-item', title: extraTitle })] }
        : c,
    ),
  };
  return ExecutionLog.start({
    id: 'e1',
    snapshot: snapshotOf(content),
    asset: { hostname: 'NB-010', assetTag: 'PAT-1', serialNumber: 'SN-9', model: 'Dell 5420' },
    technician: 'Ana',
    now,
  });
}

const render = (log: ExecutionLog, photos = new Map<string, Uint8Array>()) =>
  new PdfReportRenderer().render(log, photos);

describe('relatório em PDF', () => {
  it('é um PDF com os dados da máquina, o checklist e o rodapé', async () => {
    const log = execution();
    log.answer('license', 'no', now);
    log.setChecked('domain-join', true, now);
    log.addNote('n1', 'Disco trocado → SSD', null, now);
    const pdf = await render(log);
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe('%PDF-');
    const text = pdfText(pdf);
    for (const expected of [
      'Relatório de formatação',
      'NB-010',
      'Empresa X (perfil versão 1)',
      'PAT-1',
      'Dell 5420',
      'Ana',
      'Em andamento',
      'Sistema Operacional',
      'Feito',
      'Pendente',
      'Há licença Windows Pro na BIOS/etiqueta? Não',
      'Notas do atendimento',
      'Disco trocado -> SSD',
      'Técnico responsável',
      'Recebido por',
      'Página 1 de',
    ])
      expect(text, expected).toContain(expected);
  });

  it('nunca escreve o valor de um segredo: aparece mascarado', async () => {
    const text = pdfText(await render(execution()));
    expect(text).not.toContain(SECRET);
    expect(text).toContain('empresa.local');
    expect(text).toContain('Senha do admin: ••••••');
  });

  it('fotos JPEG e PNG entram numeradas; WebP e arquivo sumido viram aviso', async () => {
    const log = execution();
    const add = (
      id: string,
      fileName: string,
      contentType: 'image/jpeg' | 'image/png' | 'image/webp',
    ) =>
      log.addEvidence(
        { id, itemId: 'domain-join', fileName, contentType, size: 10, createdAt: now },
        now,
      );
    add('f1', 'bios.jpg', 'image/jpeg');
    add('f2', 'serie.png', 'image/png');
    add('f3', 'tela.webp', 'image/webp');
    add('f4', 'sumiu.jpg', 'image/jpeg');
    const pdf = await render(
      log,
      new Map<string, Uint8Array>([
        ['f1', TINY_JPEG],
        ['f2', TINY_PNG],
        ['f3', FAKE_WEBP],
      ]),
    );
    expect(imageCount(pdf)).toBe(2);
    const text = pdfText(pdf);
    expect(text).toContain('Foto 1 de 4');
    expect(text).toContain('bios.jpg');
    expect(text).toContain('4 anexadas');
    expect(text).toMatch(/tela\.webp \(não incluída: formato não suportado/);
    expect(text).toMatch(/sumiu\.jpg \(não incluída: arquivo não encontrado\)/);
  });

  it('texto longo e caracteres fora da fonte não derrubam o relatório; quebra páginas', async () => {
    const log = execution('Item com emoji 🚀 e sinal ≥ e hash ' + 'a1b2c3'.repeat(40));
    for (let i = 0; i < 60; i++) log.addNote(`n${i}`, `Observação ${i} `.repeat(12), null, now);
    const pdf = await render(log);
    const pages = await pageCount(pdf);
    expect(pages).toBeGreaterThan(1);
    const text = pdfText(pdf);
    expect(text).toContain('Item com emoji ? e sinal >=');
    expect(text).toContain(`Página ${pages} de ${pages}`);
  });
});
