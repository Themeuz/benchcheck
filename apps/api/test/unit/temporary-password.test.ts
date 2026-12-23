import { describe, expect, it } from 'vitest';
import {
  generateTemporaryPassword,
  TEMPORARY_PASSWORD_LENGTH,
  validatePassword,
} from '../../src/domain';

/** Aleatoriedade previsível para teste: sequência fixa de "sorteios". */
function seeded(seed: number) {
  let x = seed;
  return (max: number) => {
    x = (x * 1103515245 + 12345) % 2 ** 31;
    return x % max;
  };
}

describe('generateTemporaryPassword', () => {
  it('gera 16 caracteres que sempre passam na política', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const p = generateTemporaryPassword(seeded(seed));
      expect([...p]).toHaveLength(TEMPORARY_PASSWORD_LENGTH);
      expect(validatePassword(p)).toEqual([]);
    }
  });

  it('não usa caracteres que se confundem ao ditar ou copiar', () => {
    for (let seed = 1; seed <= 200; seed++)
      expect(generateTemporaryPassword(seeded(seed))).not.toMatch(/[0O1lI]/);
  });

  it('sementes diferentes geram senhas diferentes', () => {
    const all = new Set(
      Array.from({ length: 50 }, (_, i) => generateTemporaryPassword(seeded(i + 1))),
    );
    expect(all.size).toBe(50);
  });

  it('falha alto com fonte de aleatoriedade quebrada em vez de gerar senha fraca', () => {
    expect(() => generateTemporaryPassword(() => 0)).toThrow(/aleatoriedade/);
  });
});
