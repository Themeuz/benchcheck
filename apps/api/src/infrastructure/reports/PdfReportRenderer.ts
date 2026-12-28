import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib';
import { renderTemplate, type ChecklistItem, type ExecutionLog } from '../../domain';
import type { ReportPdfRenderer } from '../../application/ports';

const STATUS_LABEL = {
  in_progress: 'Em andamento',
  completed: 'Concluído',
  aborted: 'Cancelado',
} as const;

const fmt = (d: Date | null) =>
  d
    ? d.toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : '—';

/* A4 em pontos, margens de 2 cm. */
const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 56.7;
const CONTENT_WIDTH = PAGE.width - MARGIN * 2;
const MARK_WIDTH = 58;
const PHOTO_MAX_HEIGHT = 255; // ~9 cm

const INK = rgb(0.2, 0.16, 0.11);
const INK_2 = rgb(0.38, 0.31, 0.22);
const HAIRLINE = rgb(0.85, 0.8, 0.72);
const DONE = rgb(0.29, 0.37, 0.2);
const CRITICAL = rgb(0.6, 0.21, 0.15);

/** Troca o que a fonte padrão do PDF (WinAnsi) não sabe desenhar. */
const REPLACEMENTS: Record<string, string> = {
  '→': '->',
  '←': '<-',
  '✓': 'v',
  '✔': 'v',
  '✗': 'x',
  '≥': '>=',
  '≤': '<=',
  '\t': ' ',
};

type Mark = { label: string; color: ReturnType<typeof rgb> };

/**
 * Relatório de entrega em PDF, gerado no servidor sem navegador (pdf-lib, fontes padrão do PDF).
 * Mesmo conteúdo do relatório da tela: dados da máquina, checklist, fotos numeradas, notas e
 * assinaturas. Valores secretos são SEMPRE mascarados. Foto em formato que o PDF não aceita
 * (WebP) ou que sumiu do armazenamento vira uma linha de aviso.
 */
export class PdfReportRenderer implements ReportPdfRenderer {
  async render(
    execution: ExecutionLog,
    photos: ReadonlyMap<string, Uint8Array>,
  ): Promise<Uint8Array> {
    const s = execution.snapshotState;
    const { views, progress } = execution.evaluate();
    const doc = await PDFDocument.create();
    doc.setTitle(`Relatório de formatação ${s.asset.hostname}`);
    doc.setProducer('Kintsugi');
    doc.setCreator('Kintsugi');
    const w = new Writer(
      doc,
      await doc.embedFont(StandardFonts.Helvetica),
      await doc.embedFont(StandardFonts.HelveticaBold),
    );

    const t = (text: string) => renderTemplate(text, s.snapshot.variables);
    const allItems = s.snapshot.categories.flatMap((c) => c.items);
    const titleOf = (id: string) => t(allItems.find((i) => i.id === id)?.title ?? id);
    const orderedEvidence = s.snapshot.categories.flatMap((c) =>
      c.items.flatMap((i) => s.evidence.filter((e) => e.itemId === i.id)),
    );
    const photoNumber = new Map(orderedEvidence.map((e, index) => [e.id, index + 1]));

    // Cabeçalho
    w.text('Relatório de formatação', { size: 11, color: INK_2 });
    w.text(s.asset.hostname, { size: 22, bold: true, gapAfter: 10 });

    const meta: Array<[string, string | null]> = [
      ['Empresa', `${s.snapshot.name} (perfil versão ${s.snapshot.version})`],
      ['Hostname', s.asset.hostname],
      ['Patrimônio', s.asset.assetTag],
      ['Número de série', s.asset.serialNumber],
      ['Modelo', s.asset.model],
      ['Técnico', s.technician],
      ['Status', `${STATUS_LABEL[s.status]}${s.completedWithPending ? ' com pendências' : ''}`],
      ['Início', fmt(s.startedAt)],
      ['Fim', fmt(s.finishedAt)],
      ['Conferência', `${progress.resolved} de ${progress.total} itens (${progress.percent}%)`],
      [
        'Fotos',
        orderedEvidence.length > 0
          ? `${orderedEvidence.length} anexada${orderedEvidence.length === 1 ? '' : 's'}`
          : null,
      ],
    ];
    for (const [label, value] of meta) if (value) w.pair(label, value);
    w.space(10);

    if (s.abortReason) w.callout('Motivo do cancelamento: ', s.abortReason);
    else if (s.closingNote) w.callout('Observação de entrega: ', s.closingNote);

    // Checklist
    for (const category of s.snapshot.categories) {
      const items = category.items.filter(
        (i) => views.get(i.id)?.visible || s.evidence.some((e) => e.itemId === i.id),
      );
      if (items.length === 0) continue;
      w.space(8);
      w.ensure(40);
      w.text(category.title, { size: 13, bold: true, gapAfter: 4 });
      for (const item of items) {
        const view = views.get(item.id);
        const state = s.itemStates.get(item.id);
        const mark = markOf(item, view?.visible ?? false, view?.resolved ?? false, state);
        let line = t(item.title);
        if (item.severity === 'critical') line += '  (crítico)';
        if (!view?.visible) line += '  (oculto pelas respostas atuais)';
        const answer = item.options.find((o) => o.id === state?.answerOptionId)?.label;
        const value = answer ?? state?.inputValue;
        // "Há licença?" vira "Há licença? Não"; "Hostname" vira "Hostname: NB-01".
        if (value) line += `${/[?:]$/.test(line) ? ' ' : ': '}${value}`;
        w.item(mark, line);
        if (state?.notApplicableReason)
          w.text(`Não se aplica: ${state.notApplicableReason}`, {
            size: 9,
            color: INK_2,
            indent: MARK_WIDTH,
          });

        for (const evidence of s.evidence.filter((e) => e.itemId === item.id)) {
          const number = photoNumber.get(evidence.id) ?? 0;
          const caption = `Foto ${number} de ${orderedEvidence.length} · ${fmt(evidence.createdAt)} · ${evidence.fileName}`;
          const image = await embedPhoto(doc, photos.get(evidence.id));
          if (image) w.photo(image, caption);
          else
            w.text(
              `${caption} (não incluída: ${photos.has(evidence.id) ? 'formato não suportado no PDF, abra no sistema' : 'arquivo não encontrado'})`,
              { size: 9, color: INK_2, indent: MARK_WIDTH },
            );
        }
        w.rule();
      }
    }

    // Notas
    if (s.notes.length > 0) {
      w.space(12);
      w.ensure(40);
      w.text('Notas do atendimento', { size: 13, bold: true, gapAfter: 4 });
      for (const note of s.notes) {
        const ref = note.itemId ? `, sobre "${titleOf(note.itemId)}"` : '';
        w.text(`${fmt(note.createdAt)}${ref}: ${note.text}`, { size: 10, gapAfter: 3 });
      }
    }

    // Assinaturas
    w.space(48);
    w.ensure(40);
    w.signatures(['Técnico responsável', 'Recebido por']);

    // Rodapé em todas as páginas
    const pages = doc.getPages();
    const generated = `Gerado por Kintsugi em ${fmt(new Date())}`;
    pages.forEach((page, index) => {
      w.footer(page, generated, `Página ${index + 1} de ${pages.length}`);
    });

    return doc.save();
  }
}

function markOf(
  item: ChecklistItem,
  visible: boolean,
  resolved: boolean,
  state: { notApplicableReason: string | null } | undefined,
): Mark {
  if (!visible) return { label: 'Oculto', color: INK_2 };
  if (item.kind === 'info') return { label: 'Info', color: INK_2 };
  if (state?.notApplicableReason) return { label: 'N/A', color: INK_2 };
  if (resolved) return { label: 'Feito', color: DONE };
  return { label: 'Pendente', color: CRITICAL };
}

/** Pelo conteúdo do arquivo, não pela extensão: o PDF só aceita JPEG e PNG. */
async function embedPhoto(doc: PDFDocument, data: Uint8Array | undefined) {
  if (!data || data.length < 4) return null;
  try {
    if (data[0] === 0xff && data[1] === 0xd8) return await doc.embedJpg(data);
    if (data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47)
      return await doc.embedPng(data);
  } catch {
    return null; // arquivo corrompido: vira aviso, não derruba o relatório
  }
  return null;
}

/** Escreve de cima para baixo, quebrando linhas e páginas. */
class Writer {
  private page: PDFPage;
  private y: number;
  private readonly supported: Set<number>;

  constructor(
    private readonly doc: PDFDocument,
    private readonly regular: PDFFont,
    private readonly bold: PDFFont,
  ) {
    this.supported = new Set([...regular.getCharacterSet(), ...bold.getCharacterSet()]);
    this.page = doc.addPage([PAGE.width, PAGE.height]);
    this.y = PAGE.height - MARGIN;
  }

  /** Texto que a fonte padrão consegue desenhar; o resto vira equivalente ou "?". */
  private clean(text: string): string {
    return [...text.normalize('NFC')]
      .map((ch) => {
        if (ch === '\n') return '\n';
        if (REPLACEMENTS[ch] !== undefined) return REPLACEMENTS[ch];
        const code = ch.codePointAt(0)!;
        if (code < 32) return ' ';
        return this.supported.has(code) ? ch : '?';
      })
      .join('');
  }

  private wrap(text: string, font: PDFFont, size: number, width: number): string[] {
    const lines: string[] = [];
    for (const paragraph of this.clean(text).split('\n')) {
      let line = '';
      for (const word of paragraph.split(/ +/)) {
        const candidate = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(candidate, size) <= width) {
          line = candidate;
          continue;
        }
        if (line) lines.push(line);
        // Palavra maior que a linha (hash, número de série longo): quebra por caractere.
        let rest = word;
        while (font.widthOfTextAtSize(rest, size) > width) {
          let cut = rest.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > width) cut--;
          lines.push(rest.slice(0, cut));
          rest = rest.slice(cut);
        }
        line = rest;
      }
      lines.push(line);
    }
    return lines;
  }

  ensure(height: number): void {
    if (this.y - height < MARGIN + 24) {
      this.page = this.doc.addPage([PAGE.width, PAGE.height]);
      this.y = PAGE.height - MARGIN;
    }
  }

  space(points: number): void {
    this.y -= points;
  }

  text(
    text: string,
    opts: {
      size?: number;
      bold?: boolean;
      color?: ReturnType<typeof rgb>;
      indent?: number;
      gapAfter?: number;
    } = {},
  ): void {
    const size = opts.size ?? 10;
    const font = opts.bold ? this.bold : this.regular;
    const indent = opts.indent ?? 0;
    const lineHeight = size * 1.35;
    for (const line of this.wrap(text, font, size, CONTENT_WIDTH - indent)) {
      this.ensure(lineHeight);
      this.y -= lineHeight;
      this.page.drawText(line, {
        x: MARGIN + indent,
        y: this.y + size * 0.25,
        size,
        font,
        color: opts.color ?? INK,
      });
    }
    this.y -= opts.gapAfter ?? 0;
  }

  pair(label: string, value: string): void {
    const size = 10;
    const labelWidth = 120;
    const lines = this.wrap(value, this.bold, size, CONTENT_WIDTH - labelWidth);
    const height = lines.length * size * 1.35 + 5;
    this.ensure(height);
    this.page.drawText(this.clean(label), {
      x: MARGIN,
      y: this.y - size * 1.1,
      size,
      font: this.regular,
      color: INK_2,
    });
    lines.forEach((line, index) => {
      this.page.drawText(line, {
        x: MARGIN + labelWidth,
        y: this.y - size * 1.1 - index * size * 1.35,
        size,
        font: this.bold,
        color: INK,
      });
    });
    this.y -= height;
    this.hairline();
  }

  callout(label: string, value: string): void {
    this.text(`${label}${value}`, { size: 10, gapAfter: 6 });
  }

  item(mark: Mark, text: string): void {
    const size = 10;
    const lines = this.wrap(text, this.regular, size, CONTENT_WIDTH - MARK_WIDTH);
    const lineHeight = size * 1.35;
    this.ensure(Math.min(lines.length, 3) * lineHeight + 4);
    this.y -= 4;
    this.page.drawText(this.clean(mark.label), {
      x: MARGIN,
      y: this.y - lineHeight + size * 0.25,
      size: 9,
      font: this.bold,
      color: mark.color,
    });
    for (const line of lines) {
      this.ensure(lineHeight);
      this.y -= lineHeight;
      this.page.drawText(line, {
        x: MARGIN + MARK_WIDTH,
        y: this.y + size * 0.25,
        size,
        font: this.regular,
        color: INK,
      });
    }
  }

  photo(image: PDFImage, caption: string): void {
    const maxWidth = CONTENT_WIDTH - MARK_WIDTH;
    const scale = Math.min(maxWidth / image.width, PHOTO_MAX_HEIGHT / image.height, 1);
    const width = image.width * scale;
    const height = image.height * scale;
    // Foto e legenda na mesma página: nunca cortada entre duas.
    this.ensure(height + 26);
    this.y -= 6 + height;
    this.page.drawImage(image, { x: MARGIN + MARK_WIDTH, y: this.y, width, height });
    this.text(caption, { size: 8.5, color: INK_2, indent: MARK_WIDTH, gapAfter: 2 });
  }

  private hairline(): void {
    this.page.drawLine({
      start: { x: MARGIN, y: this.y + 2 },
      end: { x: MARGIN + CONTENT_WIDTH, y: this.y + 2 },
      thickness: 0.5,
      color: HAIRLINE,
    });
  }

  rule(): void {
    this.y -= 4;
    this.hairline();
  }

  signatures(labels: string[]): void {
    const gap = 40;
    const width = (CONTENT_WIDTH - gap * (labels.length - 1)) / labels.length;
    labels.forEach((label, index) => {
      const x = MARGIN + index * (width + gap);
      this.page.drawLine({
        start: { x, y: this.y },
        end: { x: x + width, y: this.y },
        thickness: 0.8,
        color: INK,
      });
      this.page.drawText(this.clean(label), {
        x,
        y: this.y - 14,
        size: 9.5,
        font: this.regular,
        color: INK_2,
      });
    });
    this.y -= 20;
  }

  footer(page: PDFPage, left: string, right: string): void {
    const size = 8;
    page.drawText(this.clean(left), {
      x: MARGIN,
      y: MARGIN / 2,
      size,
      font: this.regular,
      color: INK_2,
    });
    const text = this.clean(right);
    page.drawText(text, {
      x: PAGE.width - MARGIN - this.regular.widthOfTextAtSize(text, size),
      y: MARGIN / 2,
      size,
      font: this.regular,
      color: INK_2,
    });
  }
}
