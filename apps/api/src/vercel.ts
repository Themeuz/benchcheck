/**
 * Entrada da função do Vercel. O build (`pnpm build:vercel`) empacota este arquivo em
 * `.vercel/output/functions/api/server.func`. Toda rota /api cai aqui; o site estático
 * é servido pela CDN do Vercel com os mesmos cabeçalhos de segurança.
 */
import type { FastifyInstance } from 'fastify';
import { loadConfig } from './infrastructure/config/config';
import { nodeHandler } from './presentation/http/nodeHandler';
import { createServer } from './server';

let ready: Promise<FastifyInstance> | null = null;

/** Uma montagem por instância; se falhar (configuração), a próxima requisição tenta de novo. */
function getApp(): Promise<FastifyInstance> {
  ready ??= (async () => {
    const config = loadConfig(process.env);
    // As migrations rodam no build, uma vez por deploy (ver scripts/build-vercel.ts).
    const { app } = await createServer(config, { migrate: false, serveWeb: false });
    await app.ready();
    return app;
  })().catch((error: unknown) => {
    ready = null;
    throw error;
  });
  return ready;
}

export default nodeHandler(getApp);
