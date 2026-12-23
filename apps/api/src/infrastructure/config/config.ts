import { existsSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..');
export const ENV_FILE = resolve(REPO_ROOT, '.env');

export interface AppConfig {
  port: number;
  host: string;
  /** Caminho do arquivo local ou URL do Turso (libsql://...). */
  databaseUrl: string;
  /** Token do Turso; vazio no uso local. */
  databaseAuthToken?: string;
  masterKey: string;
  technicianName: string;
  webDistPath: string;
  isProduction: boolean;
  /** Nomes aceitos no cabeçalho Host, além de localhost. */
  allowedHosts: string[];
  trustProxy: boolean;
  /** Domínios de e-mail aceitos nas contas (ALLOWED_EMAIL_DOMAINS). */
  allowedEmailDomains: string[];
  /** Cookie de sessão só por HTTPS. Liga sozinho no Vercel. */
  secureCookies: boolean;
  /** Uso sem login enquanto não houver contas: só em localhost, com banco em arquivo e sem HTTPS. */
  localModeWithoutAccounts: boolean;
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1'];

/** Lê ALLOWED_HOSTS ("bench.exemplo.com, 10.0.0.5") e sempre inclui os nomes locais. */
export function parseAllowedHosts(value: string | undefined): string[] {
  const extra = (value ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set([...LOCAL_HOSTS, ...extra])];
}

/** Carrega `.env` da raiz (se existir) e valida a configuração. */
export function loadConfig(): AppConfig {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

  const masterKey = process.env.MASTER_KEY?.trim();
  if (!masterKey) {
    throw new Error(
      'MASTER_KEY ausente. Rode `pnpm setup:key` na raiz do projeto para gerar o arquivo .env.',
    );
  }

  // DATABASE_URL (Turso) tem prioridade; sem ela, usa o arquivo local de DATABASE_PATH.
  const remoteUrl = process.env.DATABASE_URL?.trim();
  const dbPath = process.env.DATABASE_PATH?.trim() || 'data/benchcheck.db';

  const host = process.env.HOST ?? '127.0.0.1';
  const secureCookies = process.env.SECURE_COOKIES === 'true' || process.env.VERCEL === '1';

  return {
    port: Number(process.env.PORT ?? 4317),
    // Padrão só localhost. Expor na rede exige contas: o modo local sem login desliga sozinho.
    host,
    databaseUrl: remoteUrl || (isAbsolute(dbPath) ? dbPath : resolve(REPO_ROOT, dbPath)),
    databaseAuthToken: process.env.TURSO_AUTH_TOKEN?.trim() || undefined,
    masterKey,
    technicianName: process.env.TECHNICIAN_NAME?.trim() || 'Técnico',
    webDistPath: resolve(REPO_ROOT, 'apps/web/dist'),
    // Flag de linha de comando (funciona igual no Windows, macOS e Linux).
    isProduction: process.argv.includes('--production') || process.env.NODE_ENV === 'production',
    allowedHosts: parseAllowedHosts(process.env.ALLOWED_HOSTS),
    trustProxy: process.env.TRUST_PROXY === 'true',
    allowedEmailDomains: (process.env.ALLOWED_EMAIL_DOMAINS ?? '')
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean),
    secureCookies,
    localModeWithoutAccounts:
      LOCAL_HOSTS.includes(host) && !remoteUrl && !secureCookies && process.env.VERCEL !== '1',
  };
}
