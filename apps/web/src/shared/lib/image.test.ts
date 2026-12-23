import { describe, expect, it } from 'vitest';
import { asJpegName, fitWithin } from './image';

describe('redução de fotos', () => {
  it('cabe no maior lado mantendo a proporção', () => {
    expect(fitWithin(4000, 3000, 2560)).toEqual({ width: 2560, height: 1920 });
    expect(fitWithin(3000, 4000, 1920)).toEqual({ width: 1440, height: 1920 });
  });

  it('nunca amplia foto pequena', () => {
    expect(fitWithin(800, 600, 2560)).toEqual({ width: 800, height: 600 });
  });

  it('troca a extensão por .jpg', () => {
    expect(asJpegName('etiqueta.PNG')).toBe('etiqueta.jpg');
    expect(asJpegName('print.da.tela.webp')).toBe('print.da.tela.jpg');
    expect(asJpegName('sem-extensao')).toBe('sem-extensao.jpg');
    expect(asJpegName('.png')).toBe('foto.jpg');
  });
});
