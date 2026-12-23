import type { IncomingMessage, ServerResponse } from 'node:http';
import type { FastifyInstance } from 'fastify';

/** Teto do corpo lido pela função: o Vercel já recusa acima de 4,5 MB. */
const MAX_BODY_BYTES = 5 * 1024 * 1024;

async function readBody(req: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    total += buf.length;
    if (total > MAX_BODY_BYTES) return null;
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

/**
 * Liga uma requisição Node (a que a função do Vercel recebe) ao app Fastify por `inject`.
 * O corpo vai cru, sem parse do Vercel, e a resposta volta com status, cabeçalhos (inclusive
 * vários Set-Cookie) e bytes intactos. O IP do cliente segue no X-Forwarded-For.
 */
export function nodeHandler(getApp: () => Promise<FastifyInstance>) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      const app = await getApp();
      const body = await readBody(req);
      if (body === null) {
        res.statusCode = 413;
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: { code: 'VALIDATION', message: 'Envio grande demais.' } }));
        return;
      }
      const response = await app.inject({
        method: req.method as 'GET',
        url: req.url ?? '/',
        headers: req.headers,
        payload: body.length > 0 ? body : undefined,
        remoteAddress: req.socket.remoteAddress,
      });
      res.statusCode = response.statusCode;
      for (const [name, value] of Object.entries(response.headers)) {
        // O tamanho é recalculado e a conexão é da plataforma.
        if (value === undefined || name === 'content-length' || name === 'connection') continue;
        res.setHeader(name, Array.isArray(value) ? value.map(String) : String(value));
      }
      res.end(response.rawPayload);
    } catch (error) {
      // Nada do erro vai para a resposta: pode conter detalhes da configuração.
      console.error(error instanceof Error ? error.message : error);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.setHeader('cache-control', 'no-store');
      }
      res.end(
        JSON.stringify({ error: { code: 'INTERNAL', message: 'Erro interno. Tente de novo.' } }),
      );
    }
  };
}
