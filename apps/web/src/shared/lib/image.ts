import { MAX_EVIDENCE_FILE_SIZE } from '@benchcheck/contracts';

/** Fotos maiores que isto nem são abertas: decodificar uma imagem enorme trava o celular. */
export const MAX_EVIDENCE_INPUT_SIZE = 30 * 1024 * 1024;
export const MAX_EVIDENCE_INPUT_SIZE_LABEL = '30 MB';

/** Maior lado da foto reduzida: ainda dá para ler etiqueta e número de série. */
const SIDES = [2560, 1920, 1440] as const;
const QUALITIES = [0.85, 0.75, 0.65] as const;

/** Dimensões que cabem em `maxSide` mantendo a proporção; nunca amplia. */
export function fitWithin(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** `foto.PNG` vira `foto.jpg`; nome sem extensão ganha `.jpg`. */
export function asJpegName(name: string) {
  const base = name.replace(/\.[^./\\]+$/, '');
  return `${base || 'foto'}.jpg`;
}

/**
 * Deixa a foto abaixo do limite de envio. Se já cabe, vai como está (sem perder qualidade);
 * senão, é redesenhada em JPEG, diminuindo a qualidade e depois o tamanho até caber.
 */
export async function prepareEvidence(file: File): Promise<File> {
  if (file.size <= MAX_EVIDENCE_FILE_SIZE) return file;

  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    for (const side of SIDES) {
      const { width, height } = fitWithin(bitmap.width, bitmap.height, side);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas indisponível.');
      // Fundo branco: o JPEG não tem transparência (prints em PNG ficariam pretos).
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
      for (const quality of QUALITIES) {
        const blob = await new Promise<Blob | null>((done) =>
          canvas.toBlob(done, 'image/jpeg', quality),
        );
        if (blob && blob.size <= MAX_EVIDENCE_FILE_SIZE) {
          return new File([blob], asJpegName(file.name), { type: 'image/jpeg' });
        }
      }
    }
  } finally {
    bitmap.close();
  }
  throw new Error('A imagem continua grande demais depois de reduzida.');
}
