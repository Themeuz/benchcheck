import { beforeEach, describe, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({ put: vi.fn(), get: vi.fn(), del: vi.fn() }));
vi.mock('@vercel/blob', () => sdk);

import { VercelBlobEvidenceStore } from '../../src/infrastructure/storage/VercelBlobEvidenceStore';

const store = new VercelBlobEvidenceStore('token-de-teste');
beforeEach(() => vi.clearAllMocks());

describe('VercelBlobEvidenceStore', () => {
  it('grava sempre como privado, sem sufixo aleatório e sem sobrescrever', async () => {
    await store.put('evidence/e1/f1', new Uint8Array([1, 2]), 'image/png');
    expect(sdk.put).toHaveBeenCalledWith('evidence/e1/f1', Buffer.from([1, 2]), {
      access: 'private',
      token: 'token-de-teste',
      contentType: 'image/png',
      addRandomSuffix: false,
      allowOverwrite: false,
    });
  });

  it('lê os bytes do arquivo privado', async () => {
    sdk.get.mockResolvedValue({
      statusCode: 200,
      stream: new Response(new Uint8Array([7, 8])).body,
    });
    expect(await store.get('evidence/e1/f1')).toEqual(new Uint8Array([7, 8]));
    expect(sdk.get).toHaveBeenCalledWith('evidence/e1/f1', {
      access: 'private',
      token: 'token-de-teste',
    });
  });

  it('arquivo inexistente vira null', async () => {
    sdk.get.mockResolvedValue(null);
    expect(await store.get('evidence/e1/nada')).toBeNull();
  });

  it('apaga com o mesmo token', async () => {
    await store.remove('evidence/e1/f1');
    expect(sdk.del).toHaveBeenCalledWith('evidence/e1/f1', { token: 'token-de-teste' });
  });
});
