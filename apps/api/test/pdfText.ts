import { inflateSync } from 'node:zlib';
import { PDFDocument } from 'pdf-lib';

/**
 * Texto desenhado num PDF do pdf-lib (só para testes): descomprime os streams e junta as
 * strings dos operadores de texto. Fontes padrão usam WinAnsi, lido aqui como latin1/cp1252.
 */
const cp1252 = new TextDecoder('windows-1252');

export function pdfText(pdf: Uint8Array): string {
  const raw = Buffer.from(pdf);
  const parts: string[] = [];
  let at = 0;
  for (;;) {
    const start = raw.indexOf('stream', at, 'latin1');
    if (start < 0) break;
    const dataStart = start + (raw[start + 6] === 0x0d ? 8 : 7);
    const end = raw.indexOf('endstream', dataStart, 'latin1');
    if (end < 0) break;
    let content: string;
    try {
      content = inflateSync(raw.subarray(dataStart, end)).toString('latin1');
    } catch {
      content = raw.subarray(dataStart, end).toString('latin1');
    }
    for (const m of content.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g))
      parts.push(cp1252.decode(Buffer.from(m[1]!, 'hex')));
    for (const m of content.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)) parts.push(m[1]!);
    at = end + 9;
  }
  return parts.join('\n');
}

export const pageCount = async (pdf: Uint8Array) => (await PDFDocument.load(pdf)).getPageCount();

export const imageCount = (pdf: Uint8Array) =>
  (
    Buffer.from(pdf)
      .toString('latin1')
      .match(/\/Subtype\s*\/Image/g) ?? []
  ).length;

/** Imagens de 1x1 válidas, para os testes de foto. */
export const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
export const TINY_JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  'base64',
);
/** Cabeçalho RIFF/WEBP: o PDF não aceita, vira aviso. */
export const FAKE_WEBP = Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1');
