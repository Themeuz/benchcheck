import { createContainer } from './container';
import { loadConfig } from './infrastructure/config/config';
import { AesGcmSecretCipher } from './infrastructure/crypto/AesGcmSecretCipher';
import { openDatabase } from './infrastructure/persistence/database';
import { systemClock, uuidGenerator } from './infrastructure/system';
import { buildApp } from './presentation/http/app';

async function main() {
  const config = loadConfig();
  const { db, writes, close } = await openDatabase({
    url: config.databaseUrl,
    authToken: config.databaseAuthToken,
  });

  const container = createContainer({
    db,
    writes,
    cipher: new AesGcmSecretCipher(config.masterKey),
    clock: systemClock,
    ids: uuidGenerator,
    settings: { technicianName: config.technicianName },
    auth: {
      allowedEmailDomains: config.allowedEmailDomains,
      localModeWithoutAccounts: config.localModeWithoutAccounts,
    },
  });

  const app = await buildApp(container, {
    logger: true,
    webDistPath: config.isProduction ? config.webDistPath : undefined,
    security: { allowedHosts: config.allowedHosts },
    trustProxy: config.trustProxy,
    secureCookies: config.secureCookies,
  });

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
