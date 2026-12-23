import * as Auth from './application/auth/AuthUseCases';
import { GetDashboard } from './application/dashboard/DashboardUseCases';
import * as Exec from './application/executions/ExecutionUseCases';
import * as Prof from './application/profiles/ProfileUseCases';
import type {
  AppSettings,
  AuthSettings,
  Clock,
  IdGenerator,
  PasswordHasher,
} from './application/ports';
import { GetCurrentUser } from './application/session/SessionUseCases';
import { CreateFirstAdmin } from './application/users/CreateFirstAdmin';
import type { SecretCipher } from './infrastructure/crypto/AesGcmSecretCipher';
import { RandomSessionTokens } from './infrastructure/crypto/RandomSessionTokens';
import { ScryptPasswordHasher } from './infrastructure/crypto/ScryptPasswordHasher';
import { YamlProfileSerializer } from './infrastructure/io/YamlProfileSerializer';
import type { AppDatabase } from './infrastructure/persistence/database';
import { DrizzleExecutionRepository } from './infrastructure/persistence/repositories/DrizzleExecutionRepository';
import { DrizzleAuditLog } from './infrastructure/persistence/repositories/DrizzleAuditLog';
import { DrizzleProfileRepository } from './infrastructure/persistence/repositories/DrizzleProfileRepository';
import { DrizzleSessionRepository } from './infrastructure/persistence/repositories/DrizzleSessionRepository';
import { DrizzleUserRepository } from './infrastructure/persistence/repositories/DrizzleUserRepository';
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
  auth: AuthSettings;
  /** Troque por parâmetros mais leves só nos testes. */
  hasher?: PasswordHasher;
}

/** Composition root: liga portas às implementações concretas (injeção manual de dependências). */
export function createContainer({
  db,
  writes,
  cipher,
  clock,
  ids,
  settings,
  auth,
  hasher = new ScryptPasswordHasher(),
}: ContainerDeps) {
  const codec = new SnapshotCodec(cipher);
  const profiles = new DrizzleProfileRepository(db, codec, writes);
  const executions = new DrizzleExecutionRepository(db, codec, writes);
  const reports = new MarkdownReportRenderer();
  const users = new DrizzleUserRepository(db, writes);
  const audit = new DrizzleAuditLog(db, writes);
  const sessions = new DrizzleSessionRepository(db, writes);
  const authDeps = { users, sessions, tokens: new RandomSessionTokens(), hasher, audit, clock };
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
    auth: {
      login: new Auth.Login(authDeps),
      resolve: new Auth.ResolveSession(authDeps),
      logout: new Auth.Logout(authDeps),
      changePassword: new Auth.ChangeOwnPassword(authDeps),
    },
    users: {
      createFirstAdmin: new CreateFirstAdmin({ users, hasher, audit, clock, ids, auth }),
    },
  };
}

export type Container = ReturnType<typeof createContainer>;
