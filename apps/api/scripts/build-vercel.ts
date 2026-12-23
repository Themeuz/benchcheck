/**
 * Monta `.vercel/output` (Build Output API) a partir do front já compilado (`pnpm build`):
 * - static/: o site, servido pela CDN do Vercel;
 * - functions/api/server.func/: a API num único arquivo (esbuild), com o cliente HTTP do libSQL;
 * - config.json: rotas e cabeçalhos de segurança.
 * No deploy de produção, aplica as migrations pendentes no Turso antes de publicar.
 */
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { loadConfig, REPO_ROOT } from '../src/infrastructure/config/config';
import {
  VERCEL_FUNCTION_PATH,
  vercelFunctionConfig,
  vercelOutputConfig,
} from '../src/infrastructure/deploy/vercelOutput';
import { openDatabase } from '../src/infrastructure/persistence/database';

const webDist = resolve(REPO_ROOT, 'apps/web/dist');
const output = resolve(REPO_ROOT, '.vercel/output');
const funcDir = resolve(output, 'functions', `${VERCEL_FUNCTION_PATH}.func`);

if (!existsSync(resolve(webDist, 'index.html'))) {
  console.error('Front não compilado. Rode `pnpm build:vercel` (ele roda `pnpm build` antes).');
  process.exit(1);
}

rmSync(output, { recursive: true, force: true });
mkdirSync(funcDir, { recursive: true });
cpSync(webDist, resolve(output, 'static'), { recursive: true });

await build({
  entryPoints: [resolve(REPO_ROOT, 'apps/api/src/vercel.ts')],
  outfile: resolve(funcDir, 'index.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  // Sem disco: só o cliente HTTP do libSQL (o padrão traria o binário nativo para arquivo local).
  alias: { '@libsql/client': '@libsql/client/web' },
  // Dependências em CommonJS ainda usam require dentro do módulo ESM.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  legalComments: 'none',
  logLevel: 'warning',
});

writeFileSync(resolve(funcDir, '.vc-config.json'), JSON.stringify(vercelFunctionConfig(), null, 2));
writeFileSync(resolve(output, 'config.json'), JSON.stringify(vercelOutputConfig(), null, 2));
console.log('✔ .vercel/output montado (site estático, função da API e rotas).');

// Só no deploy de produção: prévias não mexem no banco de verdade.
if (process.env.VERCEL_ENV === 'production') {
  const config = loadConfig(process.env);
  const { close } = await openDatabase({
    url: config.databaseUrl,
    authToken: config.databaseAuthToken,
    migrate: true,
  });
  close();
  console.log('✔ Migrations aplicadas no banco de produção.');
} else if (process.env.VERCEL === '1') {
  console.log('Deploy de prévia: migrations não aplicadas.');
}
