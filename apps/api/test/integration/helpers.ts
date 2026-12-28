import { profileDocumentSchema, type ProfileDocument } from '@benchcheck/contracts';
import type { FastifyInstance } from 'fastify';
import { createContainer, type Container } from '../../src/container';
import {
  AesGcmSecretCipher,
  type SecretCipher,
} from '../../src/infrastructure/crypto/AesGcmSecretCipher';
import { openDatabase, type AppDatabase } from '../../src/infrastructure/persistence/database';
import type { EvidenceFileStore, MailSender, PasswordHasher } from '../../src/application/ports';
import type { WriteQueue } from '../../src/infrastructure/persistence/WriteQueue';
import { uuidGenerator } from '../../src/infrastructure/system';
import { buildApp, type BuildAppOptions } from '../../src/presentation/http/app';
import { ScryptPasswordHasher } from '../../src/infrastructure/crypto/ScryptPasswordHasher';
import { UserAccount, type UserRole } from '../../src/domain';
import { DrizzleUserRepository } from '../../src/infrastructure/persistence/repositories/DrizzleUserRepository';
import { FAKE_STRONG_PASSWORD } from '../fixtures/passwords';

export const TEST_EMAIL_DOMAINS = ['hinfoluz.com.br', 'evolua.com.br'];
/** scrypt leve só para os testes rodarem rápido; produção usa o padrão. */
export const fastHasher = new ScryptPasswordHasher({
  N: 2 ** 10,
  r: 8,
  p: 1,
  keyLength: 64,
  saltLength: 16,
});

export interface TestApp {
  app: FastifyInstance;
  db: AppDatabase;
  writes: WriteQueue;
  container: Container;
  /** Adianta o relógio do sistema (cada leitura do relógio já anda 1 segundo). */
  advance(ms: number): void;
  close(): Promise<void>;
}

export async function createTestApp(
  options: BuildAppOptions = {},
  deps: {
    hasher?: PasswordHasher;
    localMode?: boolean;
    evidenceFiles?: EvidenceFileStore;
    cipher?: SecretCipher;
    mail?: MailSender;
  } = {},
): Promise<TestApp> {
  const { db, writes, close } = await openDatabase(':memory:');
  let tick = Date.parse('2026-01-01T10:00:00Z');
  const container = createContainer({
    db,
    writes,
    cipher: deps.cipher ?? new AesGcmSecretCipher(AesGcmSecretCipher.generateKey()),
    clock: { now: () => new Date((tick += 1000)) },
    ids: uuidGenerator,
    settings: { technicianName: 'Técnico Teste' },
    // Como no localhost: sem contas, o técnico entra como administrador (modo local).
    auth: {
      allowedEmailDomains: TEST_EMAIL_DOMAINS,
      localModeWithoutAccounts: deps.localMode ?? true,
    },
    hasher: deps.hasher ?? fastHasher,
    evidenceFiles: deps.evidenceFiles ?? null,
    mail: deps.mail ?? null,
  });
  const app = await buildApp(container, options);
  return {
    app,
    db,
    writes,
    container,
    advance: (ms) => {
      tick += ms;
    },
    close: async () => {
      await app.close();
      close();
    },
  };
}

/** Documento no formato da API (contracts), espelhando o cenário real do Windows. */
export const sampleDocument = (): ProfileDocument =>
  profileDocumentSchema.parse({
    name: 'Empresa X',
    description: 'Perfil de integração',
    variables: [
      { key: 'domain', label: 'Domínio', isSecret: false, value: 'empresa.local' },
      { key: 'adminPassword', label: 'Senha do admin local', isSecret: true, value: 'S3nh@Forte!' },
    ],
    categories: [
      {
        id: 'os',
        title: 'Sistema Operacional',
        items: [
          {
            id: 'license',
            kind: 'decision',
            title: 'Há licença Windows Pro na BIOS/etiqueta?',
            options: [
              { id: 'yes', label: 'Sim' },
              { id: 'no', label: 'Não' },
            ],
          },
          {
            id: 'install-pro',
            kind: 'task',
            title: 'Instalar Windows 11 Pro',
            severity: 'critical',
            visibleWhen: { op: 'answerIs', itemId: 'license', optionId: 'yes' },
          },
          {
            id: 'install-home',
            kind: 'task',
            title: 'Instalar Windows 11 Home',
            visibleWhen: { op: 'answerIs', itemId: 'license', optionId: 'no' },
          },
        ],
      },
      {
        id: 'accounts',
        title: 'Contas',
        items: [
          {
            id: 'local-admin',
            kind: 'task',
            title: 'Criar usuário local admin',
            instructions: 'Senha: {{adminPassword}} — domínio {{domain}}',
          },
        ],
      },
    ],
  });

/* ------------------------------------------------------------------ */
/* Contas e sessões para os testes de acesso                            */
/* ------------------------------------------------------------------ */

let ipCounter = 0;
/** IP diferente a cada chamada, para o limite por IP não interferir nos testes de acesso. */
export const nextIp = () => `10.1.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;

/** Cria uma conta já com senha definida (sem senha provisória) e devolve o cookie de sessão. */
export async function signIn(
  t: TestApp,
  opts: { email: string; name?: string; role?: UserRole; temporary?: boolean },
): Promise<{ cookie: string; id: string }> {
  const repo = new DrizzleUserRepository(t.db, t.writes);
  const now = new Date('2026-01-01T09:00:00Z');
  const hash = await fastHasher.hash(FAKE_STRONG_PASSWORD);
  const user = UserAccount.create({
    id: `u-${opts.email.split('@')[0]}`,
    email: opts.email,
    name: opts.name ?? opts.email.split('@')[0]!,
    role: opts.role,
    temporaryPasswordHash: hash,
    allowedDomains: TEST_EMAIL_DOMAINS,
    now,
  });
  if (!opts.temporary) user.changePassword(hash, now);
  await repo.save(user);
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email: opts.email, password: FAKE_STRONG_PASSWORD },
    remoteAddress: nextIp(),
  });
  if (res.statusCode !== 200) throw new Error(`login falhou: ${res.body}`);
  const raw = res.headers['set-cookie'];
  const cookie = String(Array.isArray(raw) ? raw[0] : raw).split(';')[0]!;
  return { cookie, id: user.id };
}
