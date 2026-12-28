import * as Auth from './application/auth/AuthUseCases';
import { GetDashboard } from './application/dashboard/DashboardUseCases';
import * as Exec from './application/executions/ExecutionUseCases';
import * as Prof from './application/profiles/ProfileUseCases';
import type {
  AppSettings,
  AuthSettings,
  Clock,
  EvidenceFileStore,
  IdGenerator,
  MailSender,
  PasswordHasher,
} from './application/ports';
import * as Report from './application/executions/ReportUseCases';
import { ResolveActor } from './application/auth/Actor';
import { CreateFirstAdmin } from './application/users/CreateFirstAdmin';
import { RecoverAccountPassword } from './application/users/RecoverAccountPassword';
import * as Users from './application/users/UserAdminUseCases';
import type { SecretCipher } from './infrastructure/crypto/AesGcmSecretCipher';
import { RandomSessionTokens } from './infrastructure/crypto/RandomSessionTokens';
import { ScryptPasswordHasher } from './infrastructure/crypto/ScryptPasswordHasher';
import { secureRandom } from './infrastructure/system';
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
import { PdfReportRenderer } from './infrastructure/reports/PdfReportRenderer';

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
  /** Fotos fora do banco (Vercel Blob em produção). Sem ele, elas ficam no próprio banco. */
  evidenceFiles?: EvidenceFileStore | null;
  /** Envio do relatório por e-mail. Sem ele, o envio fica desligado. */
  mail?: MailSender | null;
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
  evidenceFiles = null,
  mail = null,
}: ContainerDeps) {
  const codec = new SnapshotCodec(cipher);
  const profiles = new DrizzleProfileRepository(db, codec, writes);
  const executions = new DrizzleExecutionRepository(db, codec, writes, evidenceFiles);
  const reports = new MarkdownReportRenderer();
  const users = new DrizzleUserRepository(db, writes);
  const audit = new DrizzleAuditLog(db, writes);
  const sessions = new DrizzleSessionRepository(db, writes);
  const authDeps = { users, sessions, tokens: new RandomSessionTokens(), hasher, audit, clock };
  const resolveSession = new Auth.ResolveSession(authDeps);
  const userDeps = { users, sessions, hasher, audit, clock, ids, random: secureRandom, auth };
  const deps = { profiles, executions, clock, ids, settings, reports, audit };
  const reportDeps = { executions, pdf: new PdfReportRenderer(), mail, clock, audit };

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
      duplicate: new Exec.DuplicateExecution(deps),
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
      reportPdf: new Report.GetExecutionReportPdf(reportDeps),
      emailReport: new Report.EmailExecutionReport(reportDeps),
      delete: new Exec.DeleteExecution(deps),
      restore: new Exec.RestoreExecution(deps),
      reopen: new Exec.ReopenExecution(deps),
    },
    dashboard: { get: new GetDashboard(deps) },
    auth: {
      login: new Auth.Login(authDeps),
      resolve: resolveSession,
      resolveActor: new ResolveActor({ users, settings, auth, resolveSession }),
      logout: new Auth.Logout(authDeps),
      changePassword: new Auth.ChangeOwnPassword(authDeps),
    },
    users: {
      createFirstAdmin: new CreateFirstAdmin({ users, hasher, audit, clock, ids, auth }),
      recoverPassword: new RecoverAccountPassword({ users, sessions, hasher, audit, clock }),
      list: new Users.ListUsers(userDeps),
      create: new Users.CreateUser(userDeps),
      update: new Users.UpdateUser(userDeps),
      setActive: new Users.SetUserActive(userDeps),
      resetPassword: new Users.ResetUserPassword(userDeps),
      revokeSessions: new Users.RevokeUserSessions(userDeps),
    },
    audit: { list: new Users.ListAudit(userDeps) },
  };
}

export type Container = ReturnType<typeof createContainer>;
