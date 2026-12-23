import type { FastifyInstance } from 'fastify';
import { createContainer } from './container';
import type { AppConfig } from './infrastructure/config/config';
import { AesGcmSecretCipher } from './infrastructure/crypto/AesGcmSecretCipher';
import { openDatabase } from './infrastructure/persistence/database';
import { VercelBlobEvidenceStore } from './infrastructure/storage/VercelBlobEvidenceStore';
import { systemClock, uuidGenerator } from './infrastructure/system';
import { buildApp } from './presentation/http/app';

/**
 * Monta o sistema a partir da configuração: banco, container e app Fastify.
 * Usado pelo servidor local (main.ts) e pela função do Vercel (vercel.ts).
 */
export async function createServer(
  config: AppConfig,
  options: { migrate?: boolean; serveWeb?: boolean } = {},
): Promise<{ app: FastifyInstance; close: () => void }> {
  const { db, writes, close } = await openDatabase({
    url: config.databaseUrl,
    authToken: config.databaseAuthToken,
    migrate: options.migrate ?? true,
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
    evidenceFiles: config.blobToken ? new VercelBlobEvidenceStore(config.blobToken) : null,
  });

  const app = await buildApp(container, {
    logger: true,
    webDistPath: options.serveWeb ? config.webDistPath : undefined,
    security: { allowedHosts: config.allowedHosts },
    trustProxy: config.trustProxy,
    secureCookies: config.secureCookies,
  });
  return { app, close };
}
