/**
 * Tokenizador mínimo e seguro para as instruções dos itens (sem HTML bruto):
 * parágrafos, listas com "- ", **negrito**, `código`, links http(s) e {{variáveis}}.
 */

export type Inline =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'code'; value: string }
  | { type: 'link'; value: string }
  | { type: 'variable'; key: string };

export type Block = { type: 'paragraph'; lines: Inline[][] } | { type: 'list'; items: Inline[][] };

const INLINE = /(\{\{\s*[a-zA-Z][a-zA-Z0-9_]*\s*\}\}|\*\*[^*]+\*\*|`[^`]+`|https?:\/\/[^\s)]+)/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const token = match[0];
    const index = match.index ?? 0;
    if (index > last) out.push({ type: 'text', value: text.slice(last, index) });
    if (token.startsWith('{{')) out.push({ type: 'variable', key: token.slice(2, -2).trim() });
    else if (token.startsWith('**')) out.push({ type: 'bold', value: token.slice(2, -2) });
    else if (token.startsWith('`')) out.push({ type: 'code', value: token.slice(1, -1) });
    else out.push({ type: 'link', value: token });
    last = index + token.length;
  }
  if (last < text.length) out.push({ type: 'text', value: text.slice(last) });
  return out;
}

export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of source.replace(/\r\n/g, '\n').split(/\n{2,}/)) {
    const lines = chunk.split('\n').filter((l) => l.trim() !== '');
    if (lines.length === 0) continue;
    if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
      blocks.push({
        type: 'list',
        items: lines.map((l) => parseInline(l.replace(/^\s*[-*]\s+/, ''))),
      });
    } else {
      blocks.push({ type: 'paragraph', lines: lines.map(parseInline) });
    }
  }
  return blocks;
}

/** Texto puro com variáveis substituídas (segredos mascarados) — para listas, títulos e diálogos. */
export function renderPlain(
  text: string,
  variables: ReadonlyMap<string, { value: string | null; isSecret: boolean }>,
): string {
  return text.replace(/\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g, (whole, key: string) => {
    const v = variables.get(key);
    if (!v) return whole;
    return v.isSecret ? '••••••' : (v.value ?? '');
  });
}

export const variableKeysIn = (text: string): string[] =>
  [...text.matchAll(/\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g)].map((m) => m[1]!);
