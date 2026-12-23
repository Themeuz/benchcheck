import { profileDocumentSchema, type ProfileDocument } from '@benchcheck/contracts';
import type { FastifyInstance } from 'fastify';
import { createContainer } from '../../src/container';
import { AesGcmSecretCipher } from '../../src/infrastructure/crypto/AesGcmSecretCipher';
import { openDatabase, type AppDatabase } from '../../src/infrastructure/persistence/database';
import { uuidGenerator } from '../../src/infrastructure/system';
import { buildApp, type BuildAppOptions } from '../../src/presentation/http/app';

export interface TestApp {
  app: FastifyInstance;
  db: AppDatabase;
  close(): Promise<void>;
}

export async function createTestApp(options: BuildAppOptions = {}): Promise<TestApp> {
  const { db, writes, close } = await openDatabase(':memory:');
  let tick = Date.parse('2026-01-01T10:00:00Z');
  const container = createContainer({
    db,
    writes,
    cipher: new AesGcmSecretCipher(AesGcmSecretCipher.generateKey()),
    clock: { now: () => new Date((tick += 1000)) },
    ids: uuidGenerator,
    settings: { technicianName: 'Técnico Teste' },
  });
  const app = await buildApp(container, options);
  return {
    app,
    db,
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
