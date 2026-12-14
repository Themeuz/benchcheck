import { describe, expect, it } from 'vitest';
import { formatDuration, parseDay } from './format';

describe('formatDuration', () => {
  it('formata minutos de forma legível', () => {
    expect(formatDuration(0)).toBe('< 1 min');
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(65)).toBe('1 h 05 min');
    expect(formatDuration(120)).toBe('2 h');
  });
});

describe('parseDay', () => {
  it('interpreta o dia no fuso local, sem deslocar a data', () => {
    const d = parseDay('2026-12-14');
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 11, 14]);
  });
});
