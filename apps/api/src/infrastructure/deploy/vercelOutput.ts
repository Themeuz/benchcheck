import { SECURITY_HEADERS } from '../../presentation/http/security';

/**
 * Configuração do Build Output API do Vercel (versão 3), gerada no build. O site estático sai
 * pela CDN com os mesmos cabeçalhos de segurança da API; toda rota /api vai para uma única
 * função; o resto cai no index.html (rotas do React Router).
 * Formato: https://vercel.com/docs/build-output-api/v3
 */
export const VERCEL_FUNCTION_PATH = 'api/server';

export function vercelOutputConfig() {
  return {
    version: 3,
    routes: [
      // Arquivos com hash no nome (o Vite troca o nome a cada build): cache longo.
      {
        src: '^/assets/(.*)$',
        headers: { 'cache-control': 'public, max-age=31536000, immutable' },
        continue: true,
      },
      { src: '^/(.*)$', headers: { ...SECURITY_HEADERS }, continue: true },
      { handle: 'filesystem' },
      { src: '^/api(?:/.*)?$', dest: `/${VERCEL_FUNCTION_PATH}` },
      { src: '^/.*$', dest: '/index.html' },
    ],
  };
}

/** `.vc-config.json` da função: Node 22, requisição crua (sem helpers do Vercel). */
export function vercelFunctionConfig() {
  return {
    runtime: 'nodejs22.x',
    handler: 'index.mjs',
    launcherType: 'Nodejs',
    // Sem helpers: o corpo chega intacto ao Fastify, que faz a validação.
    shouldAddHelpers: false,
    supportsResponseStreaming: false,
    maxDuration: 30,
  };
}
