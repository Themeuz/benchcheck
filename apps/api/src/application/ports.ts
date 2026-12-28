import type {
  Asset,
  CompanyProfile,
  ExecutionLog,
  ExecutionEvidence,
  ExecutionFact,
  ExecutionStatus,
  ProfileSnapshot,
  RandomInt,
  SessionRecord,
  UserAccount,
} from '../domain';

/* Portas (interfaces) implementadas pela camada de infraestrutura. */

export interface ProfileRepository {
  findById(id: string): Promise<CompanyProfile | null>;
  list(options: { includeArchived: boolean }): Promise<CompanyProfile[]>;
  /** Persiste o agregado; quando `publishedSnapshot` é informado, grava a nova versão na mesma transação. */
  save(profile: CompanyProfile, publishedSnapshot?: ProfileSnapshot): Promise<void>;
  delete(id: string): Promise<void>;
  findLatestVersion(profileId: string): Promise<ProfileSnapshot | null>;
}

export interface ExecutionFilter {
  profileId?: string;
  status?: ExecutionStatus;
  /** Busca por hostname, patrimônio ou serial. */
  search?: string;
  /** true lista só a lixeira; sem isso, os excluídos nunca aparecem. */
  deleted?: boolean;
  limit: number;
}

/** Modelo de leitura enxuto para listagens (evita carregar agregados inteiros). */
export interface ExecutionSummary {
  id: string;
  profileId: string;
  profileName: string;
  profileVersion: number;
  asset: Asset;
  technician: string;
  status: ExecutionStatus;
  percent: number;
  startedAt: Date;
  finishedAt: Date | null;
  deletedAt: Date | null;
}

export interface ExecutionRepository {
  findById(id: string): Promise<ExecutionLog | null>;
  save(execution: ExecutionLog, evidenceChange?: EvidenceChange): Promise<void>;
  findEvidence(
    executionId: string,
    evidenceId: string,
  ): Promise<{ evidence: ExecutionEvidence; data: Uint8Array } | null>;
  listSummaries(filter: ExecutionFilter): Promise<ExecutionSummary[]>;
  countByProfile(profileId: string): Promise<number>;
  /** Atendimentos em andamento e os finalizados a partir de `finishedSince` (painel). */
  listDashboardFacts(finishedSince: Date): Promise<ExecutionFact[]>;
}

export type EvidenceChange =
  { kind: 'add'; id: string; data: Uint8Array } | { kind: 'remove'; id: string };

/**
 * Armazenamento das fotos fora do banco (em produção, o Vercel Blob privado). Sem ele, as
 * fotos ficam no próprio banco, como no uso local. As chaves nunca viram link público: quem
 * entrega a foto é a API, depois de conferir o acesso.
 */
export interface EvidenceFileStore {
  put(key: string, data: Uint8Array, contentType: string): Promise<void>;
  /** `null` quando o arquivo não existe mais. */
  get(key: string): Promise<Uint8Array | null>;
  /** Apagar uma chave que não existe não é erro. */
  remove(key: string): Promise<void>;
}

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(): string;
}

export interface ReportRenderer {
  render(execution: ExecutionLog): string;
}

/** Relatório em PDF. `photos` traz os bytes de cada foto pelo id da evidência (as que existirem). */
export interface ReportPdfRenderer {
  render(execution: ExecutionLog, photos: ReadonlyMap<string, Uint8Array>): Promise<Uint8Array>;
}

export interface MailAttachment {
  filename: string;
  content: Uint8Array;
  contentType: string;
}

export interface MailMessage {
  to: readonly string[];
  subject: string;
  text: string;
  /** Respostas vão para quem enviou, não para o remetente técnico. */
  replyTo?: string;
  attachments: readonly MailAttachment[];
}

/** Serviço de e-mail (Resend em produção). Erros não trazem a chave nem o conteúdo. */
export interface MailSender {
  send(message: MailMessage): Promise<void>;
}

export interface AppSettings {
  readonly technicianName: string;
}

/* ------------------------------------------------------------------ */
/* Contas e auditoria                                                   */
/* ------------------------------------------------------------------ */

export interface UserRepository {
  findById(id: string): Promise<UserAccount | null>;
  /** Busca pelo e-mail já normalizado (minúsculo). */
  findByEmail(email: string): Promise<UserAccount | null>;
  list(): Promise<UserAccount[]>;
  /** Insere ou atualiza. E-mail repetido vira DomainError CONFLICT. */
  save(user: UserAccount): Promise<void>;
  countActiveAdmins(): Promise<number>;
  /** Existe alguma conta? Decide se o modo local sem login ainda vale. */
  hasAny(): Promise<boolean>;
}

/** Hash de senha lento e com sal (scrypt na infraestrutura). */
export interface PasswordHasher {
  hash(password: string): Promise<string>;
  /** Compara em tempo constante. Hash malformado devolve false, nunca lança. */
  verify(password: string, hash: string): Promise<boolean>;
}

export interface AuditEntry {
  /** Quem fez; null quando foi o terminal ou o sistema. */
  actorId: string | null;
  /** Verbo no formato "objeto.ação", por exemplo "user.created". */
  action: string;
  targetType: 'user' | 'session' | 'execution' | 'profile' | 'system';
  targetId: string | null;
  /** Detalhes sem dados sensíveis: nunca senha, token ou segredo. */
  detail?: Record<string, unknown>;
}

export interface AuditRecord extends AuditEntry {
  id: number;
  at: Date;
}

export interface AuditFilter {
  /** Registros com id menor que este (paginação para trás). */
  beforeId?: number;
  targetType?: AuditEntry['targetType'];
  targetId?: string;
  limit: number;
}

/** Trilha de auditoria: só acrescenta e lê. */
export interface AuditLog {
  append(entry: AuditEntry, at: Date): Promise<void>;
  /** Mais recentes primeiro. */
  list(filter: AuditFilter): Promise<AuditRecord[]>;
}

/** Inteiro aleatório criptograficamente seguro em [0, max). */
export type SecureRandom = RandomInt;

export interface AuthSettings {
  /** Domínios de e-mail aceitos nas contas (ALLOWED_EMAIL_DOMAINS). */
  readonly allowedEmailDomains: readonly string[];
  /**
   * Sem nenhuma conta criada, libera o uso sem login como antes (técnico do .env como
   * administrador). Só vale em localhost com banco em arquivo; nunca no Vercel ou no Turso.
   */
  readonly localModeWithoutAccounts?: boolean;
}

/* ------------------------------------------------------------------ */
/* Sessões de login                                                     */
/* ------------------------------------------------------------------ */

export interface SessionRepository {
  create(session: SessionRecord): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<SessionRecord | null>;
  touch(tokenHash: string, at: Date): Promise<void>;
  revoke(tokenHash: string, at: Date): Promise<void>;
  /** Encerra todas as sessões abertas da pessoa (troca de senha, logout geral). */
  revokeAllForUser(userId: string, at: Date): Promise<void>;
  /** Limpeza: apaga as sessões que já expiraram ou foram encerradas antes de `before`. */
  deleteStale(before: Date): Promise<void>;
}

/** Token de sessão aleatório e o hash dele (só o hash vai para o banco). */
export interface SessionTokens {
  issue(): { token: string; tokenHash: string };
  /** Hash de um token recebido; formato inválido devolve null. */
  hashOf(token: string): string | null;
}
