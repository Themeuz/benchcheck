import type { ExecutionDto } from '@benchcheck/contracts';
import { describe, expect, it } from 'vitest';
import { collectPhotos, evidenceUrl, photoLoadState } from './reportPhotos';

const file = (id: string, fileName: string, createdAt = '2026-12-28T10:00:00.000Z') => ({
  id,
  fileName,
  contentType: 'image/jpeg' as const,
  size: 10,
  createdAt,
});

const execution = {
  id: 'ex1',
  snapshot: {
    categories: [
      { id: 'c1', items: [{ id: 'a' }, { id: 'b' }] },
      { id: 'c2', items: [{ id: 'c' }] },
    ],
  },
  // fora da ordem do checklist de propósito
  items: {
    c: { evidence: [file('f3', 'rede.jpg')] },
    a: { evidence: [file('f1', 'bios.jpg'), file('f2', 'serie.jpg')] },
    b: { evidence: [] },
  },
} as unknown as ExecutionDto;

describe('fotos do relatório', () => {
  it('seguem a ordem do checklist e são numeradas a partir de 1', () => {
    const photos = collectPhotos(execution);
    expect(photos.map((p) => [p.number, p.id, p.itemId])).toEqual([
      [1, 'f1', 'a'],
      [2, 'f2', 'a'],
      [3, 'f3', 'c'],
    ]);
    expect(photos[0]!.url).toBe(evidenceUrl('ex1', 'f1'));
    expect(photos[0]!.url).toBe('/api/executions/ex1/evidence/f1');
  });

  it('sem fotos, a lista é vazia', () => {
    expect(collectPhotos({ ...execution, items: {} } as unknown as ExecutionDto)).toEqual([]);
  });

  it('a impressão só libera quando nenhuma foto está carregando', () => {
    const photos = collectPhotos(execution);
    expect(photoLoadState(photos, new Set(), new Set())).toEqual({
      total: 3,
      pending: 3,
      failed: 0,
    });
    expect(photoLoadState(photos, new Set(['f1', 'f2']), new Set())).toMatchObject({ pending: 1 });
    expect(photoLoadState(photos, new Set(['f1', 'f2', 'f3']), new Set())).toMatchObject({
      pending: 0,
      failed: 0,
    });
  });

  it('foto que falhou conta como falha, não como pendente, e ids de outra lista são ignorados', () => {
    const photos = collectPhotos(execution);
    expect(photoLoadState(photos, new Set(['f1', 'f2']), new Set(['f3', 'outra']))).toEqual({
      total: 3,
      pending: 0,
      failed: 1,
    });
    expect(photoLoadState([], new Set(['x']), new Set())).toEqual({
      total: 0,
      pending: 0,
      failed: 0,
    });
  });
});
