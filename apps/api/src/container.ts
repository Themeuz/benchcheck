import { GetDashboard } from './application/dashboard/DashboardUseCases';
import * as Exec from './application/executions/ExecutionUseCases';
import * as Prof from './application/profiles/ProfileUseCases';
import type { AppSettings, Clock, IdGenerator } from './application/ports';
import { GetCurrentUser } from './application/session/SessionUseCases';
import type { SecretCipher } from './infrastructure/crypto/AesGcmSecretCipher';
import { YamlProfileSerializer } from './infrastructure/io/YamlProfileSerializer';
import type { AppDatabase } from './infrastructure/persistence/database';
import { DrizzleExecutionRepository } from './infrastructure/persistence/repositories/DrizzleExecutionRepository';
import { DrizzleProfileRepository } from './infrastructure/persistence/repositories/DrizzleProfileRepository';
import { SnapshotCodec } from './infrastructure/persistence/SnapshotCodec';
import type { WriteQueue } from './infrastructure/persistence/WriteQueue';
import { MarkdownReportRenderer } from './infrastructure/reports/MarkdownReportRenderer';

export interface ContainerDeps {
  db: AppDatabase;
  writes: WriteQueue;
  cipher: SecretCipher;
  clock: Clock;
  ids: IdGenerator;
  settings: AppSettings;
}

/** Composition root: liga portas às implementações concretas (injeção manual de dependências). */
export function createContainer({ db, writes, cipher, clock, ids, settings }: ContainerDeps) {
  const codec = new SnapshotCodec(cipher);
  const profiles = new DrizzleProfileRepository(db, codec, writes);
  const executions = new DrizzleExecutionRepository(db, codec, writes);
  const reports = new MarkdownReportRenderer();
  const deps = { profiles, executions, clock, ids, settings, reports };

  return {
    yaml: new YamlProfileSerializer(),
    profiles: {
      list: new Prof.ListProfiles(deps),
      get: new Prof.GetProfile(deps),
      create: new Prof.CreateProfile(deps),
      update: new Prof.UpdateProfile(deps),
      publish: new Prof.PublishProfile(deps),
      duplicate: new Prof.DuplicateProfile(deps),
      setArchived: new Prof.SetProfileArchived(deps),
      delete: new Prof.DeleteProfile(deps),
      revealSecret: new Prof.RevealProfileSecret(deps),
      export: new Prof.ExportProfile(deps),
    },
    executions: {
      start: new Exec.StartExecution(deps),
      updateItem: new Exec.UpdateExecutionItem(deps),
      addNote: new Exec.AddExecutionNote(deps),
      addEvidence: new Exec.AddExecutionEvidence(deps),
      removeEvidence: new Exec.RemoveExecutionEvidence(deps),
      getEvidence: new Exec.GetExecutionEvidence(deps),
      complete: new Exec.CompleteExecution(deps),
      abort: new Exec.AbortExecution(deps),
      get: new Exec.GetExecution(deps),
      list: new Exec.ListExecutions(deps),
      revealSecret: new Exec.RevealExecutionSecret(deps),
      report: new Exec.GetExecutionReport(deps),
    },
    dashboard: { get: new GetDashboard(deps) },
    session: { currentUser: new GetCurrentUser(deps) },
  };
}

export type Container = ReturnType<typeof createContainer>;
