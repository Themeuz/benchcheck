import { sql } from 'drizzle-orm';
import { blob, index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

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
  },
  (t) => [
    index('executions_by_profile').on(t.profileId),
    index('executions_by_status').on(t.status),
    index('executions_by_hostname').on(t.hostname),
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
    data: blob('data', { mode: 'buffer' }).notNull(),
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
    at: timestamp('at')
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
  },
  (t) => [primaryKey({ columns: [t.executionId, t.seq] })],
);
