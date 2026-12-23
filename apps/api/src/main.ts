import { loadConfig } from './infrastructure/config/config';
import { createServer } from './server';

async function main() {
  const config = loadConfig();
  const { app, close } = await createServer(config, { serveWeb: config.isProduction });

  const shutdown = async () => {
    await app.close();
    close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: config.port, host: config.host });
  app.log.info(
    `BenchCheck pronto em http://${config.host === '127.0.0.1' ? 'localhost' : config.host}:${config.port}`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
