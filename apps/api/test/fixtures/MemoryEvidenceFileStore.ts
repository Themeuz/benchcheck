import type { EvidenceFileStore } from '../../src/application/ports';

/** Armazenamento externo de fotos só em memória, para os testes (faz o papel do Vercel Blob). */
export class MemoryEvidenceFileStore implements EvidenceFileStore {
  readonly files = new Map<string, { data: Uint8Array; contentType: string }>();
  /** Faz a próxima gravação falhar, como um Blob fora do ar. */
  failNextPut = false;

  async put(key: string, data: Uint8Array, contentType: string): Promise<void> {
    if (this.failNextPut) {
      this.failNextPut = false;
      throw new Error('Armazenamento indisponível.');
    }
    if (this.files.has(key)) throw new Error(`A chave ${key} já existe.`);
    this.files.set(key, { data: new Uint8Array(data), contentType });
  }

  async get(key: string): Promise<Uint8Array | null> {
    return this.files.get(key)?.data ?? null;
  }

  async remove(key: string): Promise<void> {
    this.files.delete(key);
  }
}
