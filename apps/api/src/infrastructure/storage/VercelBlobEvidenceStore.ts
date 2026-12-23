import { del, get, put } from '@vercel/blob';
import type { EvidenceFileStore } from '../../application/ports';

/**
 * Fotos no Vercel Blob com acesso privado: não existe link público. A API lê o arquivo com o
 * token e só entrega depois de conferir o acesso de quem pediu (ver GetExecutionEvidence).
 * O token vem de BLOB_READ_WRITE_TOKEN, nas variáveis do Vercel; nunca do código.
 */
export class VercelBlobEvidenceStore implements EvidenceFileStore {
  constructor(private readonly token: string) {}

  async put(key: string, data: Uint8Array, contentType: string): Promise<void> {
    await put(key, Buffer.from(data), {
      access: 'private',
      token: this.token,
      contentType,
      // A chave já é única (id do atendimento e da foto): sem sufixo e sem sobrescrever.
      addRandomSuffix: false,
      allowOverwrite: false,
    });
  }

  async get(key: string): Promise<Uint8Array | null> {
    const result = await get(key, { access: 'private', token: this.token });
    if (!result || result.statusCode !== 200) return null;
    return new Uint8Array(await new Response(result.stream).arrayBuffer());
  }

  async remove(key: string): Promise<void> {
    await del(key, { token: this.token });
  }
}
