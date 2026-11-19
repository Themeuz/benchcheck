import { describe, expect, it } from 'vitest';
import { parseBlocks, parseInline, variableKeysIn } from './richText';

describe('richText', () => {
  it('reconhece variáveis, negrito, código e links', () => {
    expect(parseInline('Use **PCL6** em {{printerIp}} via `cmd` https://x.y/z')).toEqual([
      { type: 'text', value: 'Use ' },
      { type: 'bold', value: 'PCL6' },
      { type: 'text', value: ' em ' },
      { type: 'variable', key: 'printerIp' },
      { type: 'text', value: ' via ' },
      { type: 'code', value: 'cmd' },
      { type: 'text', value: ' ' },
      { type: 'link', value: 'https://x.y/z' },
    ]);
  });

  it('separa parágrafos e listas', () => {
    const blocks = parseBlocks('Linha 1\nLinha 2\n\n- a\n- b');
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'list']);
    expect(blocks[0]!.type === 'paragraph' && blocks[0]!.lines).toHaveLength(2);
  });

  it('não interpreta HTML', () => {
    expect(parseInline('<img src=x onerror=alert(1)>')).toEqual([
      { type: 'text', value: '<img src=x onerror=alert(1)>' },
    ]);
  });

  it('lista chaves de variáveis', () => {
    expect(variableKeysIn('{{a}} e {{ b_2 }}')).toEqual(['a', 'b_2']);
  });
});
