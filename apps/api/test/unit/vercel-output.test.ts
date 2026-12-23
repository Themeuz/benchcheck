import { describe, expect, it } from 'vitest';
import {
  VERCEL_FUNCTION_PATH,
  vercelFunctionConfig,
  vercelOutputConfig,
} from '../../src/infrastructure/deploy/vercelOutput';
import { SECURITY_HEADERS } from '../../src/presentation/http/security';

const routes = vercelOutputConfig().routes;
const index = (pred: (r: (typeof routes)[number]) => boolean) => routes.findIndex(pred);

describe('saída do build para o Vercel', () => {
  it('o site estático recebe os mesmos cabeçalhos de segurança da API', () => {
    const all = routes.find((r) => 'src' in r && r.src === '^/(.*)$' && 'headers' in r);
    expect(all && 'headers' in all ? all.headers : null).toEqual(SECURITY_HEADERS);
  });

  it('arquivos reais vêm antes das rotas; /api vai para a função e o resto para o index.html', () => {
    const filesystem = index((r) => 'handle' in r);
    const api = index((r) => 'dest' in r && r.dest === `/${VERCEL_FUNCTION_PATH}`);
    const spa = index((r) => 'dest' in r && r.dest === '/index.html');
    expect(filesystem).toBeGreaterThan(-1);
    expect(api).toBeGreaterThan(filesystem);
    expect(spa).toBeGreaterThan(api);
    const apiRoute = new RegExp((routes[api] as { src: string }).src);
    expect(apiRoute.test('/api/executions/1')).toBe(true);
    expect(apiRoute.test('/api')).toBe(true);
    expect(apiRoute.test('/apiary')).toBe(false);
  });

  it('a função recebe a requisição crua, em Node 22', () => {
    expect(vercelFunctionConfig()).toMatchObject({
      runtime: 'nodejs22.x',
      launcherType: 'Nodejs',
      shouldAddHelpers: false,
    });
  });
});
