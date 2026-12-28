import { describe, expect, it } from 'vitest';
import {
  envValue,
  finishKeyRotation,
  startKeyRotation,
} from '../../src/infrastructure/config/envFile';

const OLD = 'chave-antiga';
const NEW = 'chave-nova';

describe('troca da MASTER_KEY no .env', () => {
  it('a chave atual vira MASTER_KEY_PREVIOUS, a nova vira MASTER_KEY e o resto não muda', () => {
    const before = `# comentário\nMASTER_KEY=${OLD}\nPORT=4317\nALLOWED_EMAIL_DOMAINS=hinfoluz.com.br\n`;
    const after = startKeyRotation(before, NEW);
    expect(envValue(after, 'MASTER_KEY')).toBe(NEW);
    expect(envValue(after, 'MASTER_KEY_PREVIOUS')).toBe(OLD);
    expect(after).toContain('# comentário\n');
    expect(after).toContain('PORT=4317\nALLOWED_EMAIL_DOMAINS=hinfoluz.com.br\n');
  });

  it('arquivo sem quebra de linha no fim não emenda a variável nova na última', () => {
    const after = startKeyRotation(`PORT=4317\nMASTER_KEY=${OLD}`, NEW);
    expect(after.split('\n')).toEqual(
      expect.arrayContaining(['PORT=4317', `MASTER_KEY=${NEW}`, `MASTER_KEY_PREVIOUS=${OLD}`]),
    );
    expect(after.endsWith('\n')).toBe(true);
  });

  it('recusa começar sem chave atual ou com uma troca já em andamento', () => {
    expect(() => startKeyRotation('PORT=1\n', NEW)).toThrow(/ausente/);
    expect(() => startKeyRotation(`MASTER_KEY=${OLD}\nMASTER_KEY_PREVIOUS=x\n`, NEW)).toThrow(
      /em andamento/,
    );
  });

  it('termina removendo só a MASTER_KEY_PREVIOUS', () => {
    const during = startKeyRotation(`MASTER_KEY=${OLD}\nPORT=4317\n`, NEW);
    const done = finishKeyRotation(during);
    expect(envValue(done, 'MASTER_KEY_PREVIOUS')).toBe('');
    expect(envValue(done, 'MASTER_KEY')).toBe(NEW);
    expect(done).toContain('PORT=4317');
    expect(() => finishKeyRotation(done)).toThrow(/Não há troca/);
  });

  it('não confunde MASTER_KEY com MASTER_KEY_PREVIOUS', () => {
    expect(envValue('MASTER_KEY_PREVIOUS=a\nMASTER_KEY=b\n', 'MASTER_KEY')).toBe('b');
  });
});
