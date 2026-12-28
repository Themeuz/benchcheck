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
  /**
   * Chaves antigas (MASTER_KEY_PREVIOUS), só para decifrar durante a troca da MASTER_KEY.
   * Vazio fora de uma troca.
   */
  masterKeyPrevious: string[];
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
  /** Rodando numa função do Vercel (variável VERCEL=1, que o próprio Vercel define). */
  isVercel: boolean;
  /** Token do Vercel Blob para as fotos; sem ele, as fotos ficam no banco. */
  blobToken?: string;
  /** Envio do relatório por e-mail (Resend). Sem as duas variáveis, o envio fica desligado. */
  mail?: { apiKey: string; from: string };
}

type Env = Record<string, string | undefined>;

/** Variáveis sem as quais o sistema não sobe no Vercel. Só os nomes aparecem no erro, nunca os valores. */
const VERCEL_REQUIRED = [
  'MASTER_KEY',
  'DATABASE_URL',
  'TURSO_AUTH_TOKEN',
  'BLOB_READ_WRITE_TOKEN',
  'ALLOWED_EMAIL_DOMAINS',
] as const;

/** Nomes que faltam (ou estão errados) para rodar no Vercel. */
export function vercelConfigProblems(env: Env): string[] {
  const problems: string[] = VERCEL_REQUIRED.filter((name) => !env[name]?.trim()).map(
    (name) => `${name} não definida`,
  );
  const url = env.DATABASE_URL?.trim();
  // Sem disco permanente no Vercel: um banco em arquivo sumiria a cada nova instância.
  if (url && !/^(libsql|https):\/\//.test(url))
    problems.push('DATABASE_URL precisa ser libsql:// ou https://');
  return problems;
}

/** Endereços que o próprio Vercel informa (produção, deploy e branch), só o nome do host. */
export function vercelHosts(env: Env): string[] {
  return ['VERCEL_PROJECT_PRODUCTION_URL', 'VERCEL_URL', 'VERCEL_BRANCH_URL']
    .map(
      (name) =>
        env[name]
          ?.trim()
          .toLowerCase()
          .replace(/^https?:\/\//, '')
          .split('/')[0],
    )
    .filter((host): host is string => Boolean(host));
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

/**
 * MASTER_KEY_PREVIOUS: uma ou mais chaves antigas separadas por vírgula. Repetir a chave atual é
 * ignorado. O erro nunca mostra o valor.
 */
function parsePreviousKeys(value: string | undefined, current: string): string[] {
  const keys = (value ?? '')
    .split(',')
    .map((k) => k.trim())
    .filter((k) => k && k !== current);
  for (const key of keys)
    if (Buffer.from(key, 'base64').length !== 32)
      throw new Error('MASTER_KEY_PREVIOUS inválida: esperado 32 bytes em base64.');
  return [...new Set(keys)];
}

/** "relatorios@dominio" ou "Nome <relatorios@dominio>". */
const MAIL_FROM = /^([^<>\r\n]+ <)?[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>?$/;

/** RESEND_API_KEY e REPORT_EMAIL_FROM andam juntas; o erro nunca mostra a chave. */
function parseMail(env: Env): AppConfig['mail'] {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.REPORT_EMAIL_FROM?.trim();
  if (!apiKey && !from) return undefined;
  if (!apiKey || !from)
    throw new Error(
      'Para enviar relatórios por e-mail, defina RESEND_API_KEY e REPORT_EMAIL_FROM.',
    );
  if (!MAIL_FROM.test(from) || from.includes('<') !== from.endsWith('>'))
    throw new Error(
      'REPORT_EMAIL_FROM inválido: use "relatorios@seudominio" ou "Kintsugi <relatorios@seudominio>".',
    );
  return { apiKey, from };
}

/** Carrega `.env` da raiz (se existir) e valida a configuração. */
export function loadConfig(env: Env = loadEnvFromFile()): AppConfig {
  const isVercel = env.VERCEL === '1';
  if (isVercel) {
    const problems = vercelConfigProblems(env);
    if (problems.length > 0) {
      throw new Error(
        `Configuração incompleta no Vercel: ${problems.join('; ')}. Veja docs/deploy.md.`,
      );
    }
  }

  const masterKey = env.MASTER_KEY?.trim();
  if (!masterKey) {
    throw new Error(
      'MASTER_KEY ausente. Rode `pnpm setup:key` na raiz do projeto para gerar o arquivo .env.',
    );
  }

  const masterKeyPrevious = parsePreviousKeys(env.MASTER_KEY_PREVIOUS, masterKey);

  // DATABASE_URL (Turso) tem prioridade; sem ela, usa o arquivo local de DATABASE_PATH.
  const remoteUrl = env.DATABASE_URL?.trim();
  const dbPath = env.DATABASE_PATH?.trim() || 'data/benchcheck.db';

  const host = env.HOST ?? '127.0.0.1';
  const secureCookies = env.SECURE_COOKIES === 'true' || isVercel;

  return {
    port: Number(env.PORT ?? 4317),
    // Padrão só localhost. Expor na rede exige contas: o modo local sem login desliga sozinho.
    host,
    databaseUrl: remoteUrl || (isAbsolute(dbPath) ? dbPath : resolve(REPO_ROOT, dbPath)),
    databaseAuthToken: env.TURSO_AUTH_TOKEN?.trim() || undefined,
    masterKey,
    masterKeyPrevious,
    technicianName: env.TECHNICIAN_NAME?.trim() || 'Técnico',
    webDistPath: resolve(REPO_ROOT, 'apps/web/dist'),
    // Flag de linha de comando (funciona igual no Windows, macOS e Linux).
    isProduction: process.argv.includes('--production') || env.NODE_ENV === 'production',
    allowedHosts: [
      ...new Set([...parseAllowedHosts(env.ALLOWED_HOSTS), ...(isVercel ? vercelHosts(env) : [])]),
    ],
    // No Vercel o IP do cliente chega no X-Forwarded-For, que o próprio Vercel preenche.
    trustProxy: env.TRUST_PROXY === 'true' || isVercel,
    allowedEmailDomains: (env.ALLOWED_EMAIL_DOMAINS ?? '')
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean),
    secureCookies,
    localModeWithoutAccounts:
      LOCAL_HOSTS.includes(host) && !remoteUrl && !secureCookies && !isVercel,
    isVercel,
    blobToken: env.BLOB_READ_WRITE_TOKEN?.trim() || undefined,
    mail: parseMail(env),
  };
}

function loadEnvFromFile(): Env {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  return process.env;
}
