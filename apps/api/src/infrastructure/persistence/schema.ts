import { sql } from 'drizzle-orm';
import {
  blob,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';

/*
 * Modelo híbrido: tabelas relacionais para o que é consultado/filtrado e
 * colunas JSON para estruturas polimórficas (condições, opções, snapshots).
 * Valores de variáveis secretas são gravados SEMPRE cifrados (AES-256-GCM).
 */

const timestamp = (name: string) => integer(name, { mode: 'timestamp_ms' });

export const profiles = sqliteTable('profiles', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  status: text('status', { enum: ['active', 'archived'] })
    .notNull()
    .default('active'),
  version: integer('version').notNull().default(0),
  hasUnpublishedChanges: integer('has_unpublished_changes', { mode: 'boolean' })
    .notNull()
    .default(true),
  createdAt: timestamp('created_at').notNull(),
  updatedAt: timestamp('updated_at').notNull(),
});

export const profileVariables = sqliteTable(
  'profile_variables',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    label: text('label').notNull(),
    /** Texto puro para variáveis comuns; envelope cifrado para segredos. */
    value: text('value').notNull(),
    isSecret: integer('is_secret', { mode: 'boolean' }).notNull().default(false),
    position: integer('position').notNull(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.key] })],
);

export const checklistCategories = sqliteTable(
  'checklist_categories',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    id: text('id').notNull(),
    title: text('title').notNull(),
    icon: text('icon'),
    position: integer('position').notNull(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.id] })],
);

export const checklistItems = sqliteTable(
  'checklist_items',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    id: text('id').notNull(),
    categoryId: text('category_id').notNull(),
    position: integer('position').notNull(),
    kind: text('kind', { enum: ['task', 'decision', 'input', 'info'] }).notNull(),
    title: text('title').notNull(),
    instructions: text('instructions').notNull().default(''),
    severity: text('severity', { enum: ['normal', 'important', 'critical'] }).notNull(),
    isGate: integer('is_gate', { mode: 'boolean' }).notNull().default(false),
    optionsJson: text('options_json').notNull().default('[]'),
    inputJson: text('input_json'),
    visibleWhenJson: text('visible_when_json'),
    attachmentsJson: text('attachments_json').notNull().default('[]'),
  },
  (t) => [
    primaryKey({ columns: [t.profileId, t.id] }),
    index('items_by_category').on(t.profileId, t.categoryId),
  ],
);

export const profileVersions = sqliteTable(
  'profile_versions',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    /** Snapshot completo do perfil (segredos cifrados). */
    snapshotJson: text('snapshot_json').notNull(),
    publishedAt: timestamp('published_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.version] })],
);

export const executions = sqliteTable(
  'executions',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'restrict' }),
    profileVersion: integer('profile_version').notNull(),
    profileName: text('profile_name').notNull(),
    snapshotJson: text('snapshot_json').notNull(),
    hostname: text('hostname').notNull(),
    assetTag: text('asset_tag'),
    serialNumber: text('serial_number'),
    model: text('model'),
    technician: text('technician').notNull(),
    status: text('status', { enum: ['in_progress', 'completed', 'aborted'] }).notNull(),
    percent: integer('percent').notNull().default(0),
    completedWithPending: integer('completed_with_pending', { mode: 'boolean' })
      .notNull()
      .default(false),
    closingNote: text('closing_note').notNull().default(''),
    abortReason: text('abort_reason'),
    startedAt: timestamp('started_at').notNull(),
    finishedAt: timestamp('finished_at'),
    /** Conta que abriu o atendimento (nulo nos atendimentos de antes do login). */
    createdBy: text('created_by').references((): AnySQLiteColumn => users.id),
    /** Exclusão reversível: o atendimento some das listas, mas continua no banco. */
    deletedAt: timestamp('deleted_at'),
    deletedBy: text('deleted_by').references((): AnySQLiteColumn => users.id),
  },
  (t) => [
    index('executions_by_profile').on(t.profileId),
    index('executions_by_status').on(t.status),
    index('executions_by_hostname').on(t.hostname),
    index('executions_by_deleted').on(t.deletedAt),
  ],
);

export const executionItemStates = sqliteTable(
  'execution_item_states',
  {
    executionId: text('execution_id')
      .notNull()
      .references(() => executions.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    checked: integer('checked', { mode: 'boolean' }).notNull().default(false),
    answerOptionId: text('answer_option_id'),
    inputValue: text('input_value'),
    notApplicableReason: text('not_applicable_reason'),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.executionId, t.itemId] })],
);

export const executionNotes = sqliteTable(
  'execution_notes',
  {
    id: text('id').primaryKey(),
    executionId: text('execution_id')
      .notNull()
      .references(() => executions.id, { onDelete: 'cascade' }),
    itemId: text('item_id'),
    text: text('text').notNull(),
    createdAt: timestamp('created_at').notNull(),
  },
  (t) => [index('notes_by_execution').on(t.executionId)],
);

export const executionEvidence = sqliteTable(
  'execution_evidence',
  {
    id: text('id').primaryKey(),
    executionId: text('execution_id')
      .notNull()
      .references(() => executions.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    fileName: text('file_name').notNull(),
    contentType: text('content_type', {
      enum: ['image/jpeg', 'image/png', 'image/webp'],
    }).notNull(),
    size: integer('size').notNull(),
    /** Bytes da foto quando ela fica no próprio banco (uso local e fotos antigas). */
    data: blob('data', { mode: 'buffer' }),
    /** Chave no armazenamento externo (Vercel Blob em produção); nulo quando `data` tem a foto. */
    storageKey: text('storage_key'),
    createdAt: timestamp('created_at').notNull(),
  },
  (t) => [index('evidence_by_execution_item').on(t.executionId, t.itemId)],
);

export const executionEvents = sqliteTable(
  'execution_events',
  {
    executionId: text('execution_id')
      .notNull()
      .references(() => executions.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    type: text('type').notNull(),
    itemId: text('item_id'),
    detail: text('detail'),
    /** Quem fez a ação (nulo nos eventos de antes do login). */
    actorId: text('actor_id').references((): AnySQLiteColumn => users.id),
    at: timestamp('at')
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
  },
  (t) => [primaryKey({ columns: [t.executionId, t.seq] })],
);

/* ------------------------------------------------------------------ */
/* Contas, sessões e auditoria                                          */
/* ------------------------------------------------------------------ */

/** Contas criadas pelo administrador. Nunca são apagadas, só desativadas. */
export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    /** Sempre minúsculo (normalizado no domínio). */
    email: text('email').notNull(),
    name: text('name').notNull(),
    role: text('role', { enum: ['junior', 'pleno', 'admin'] }).notNull(),
    status: text('status', { enum: ['active', 'disabled'] }).notNull(),
    /** scrypt com sal próprio; a senha nunca é gravada. */
    passwordHash: text('password_hash').notNull(),
    mustChangePassword: integer('must_change_password', { mode: 'boolean' }).notNull(),
    failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
    lockedUntil: timestamp('locked_until'),
    sessionsValidAfter: timestamp('sessions_valid_after').notNull(),
    lastLoginAt: timestamp('last_login_at'),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [uniqueIndex('users_email_unique').on(t.email), index('users_by_role').on(t.role)],
);

/**
 * Sessões de login. O navegador guarda só o token num cookie HttpOnly;
 * aqui fica o hash SHA-256 dele, então vazar o banco não entrega sessões válidas.
 */
export const sessions = sqliteTable(
  'sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    lastSeenAt: timestamp('last_seen_at').notNull(),
    revokedAt: timestamp('revoked_at'),
    /** Navegador, só para a pessoa reconhecer a sessão (cortado em 200 caracteres). */
    userAgent: text('user_agent'),
  },
  (t) => [index('sessions_by_user').on(t.userId), index('sessions_by_expiry').on(t.expiresAt)],
);

/** Trilha de auditoria das ações administrativas e de login: só recebe linhas novas. */
export const auditLog = sqliteTable(
  'audit_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    at: timestamp('at').notNull(),
    /** Quem fez a ação; nulo quando foi o sistema ou o terminal (primeiro administrador). */
    actorId: text('actor_id').references(() => users.id),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    /** JSON com detalhes. Nunca guarda senha, token ou segredo. */
    detail: text('detail'),
  },
  (t) => [
    index('audit_by_time').on(t.at),
    index('audit_by_actor').on(t.actorId),
    index('audit_by_target').on(t.targetType, t.targetId),
  ],
);
