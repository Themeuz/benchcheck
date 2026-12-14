import { and, asc, count, desc, eq, gte, like, or, type SQL } from 'drizzle-orm';
import { ExecutionLog, type ExecutionFact, type ItemState } from '../../../domain';
import type {
  ExecutionFilter,
  ExecutionRepository,
  ExecutionSummary,
} from '../../../application/ports';
import type { AppDatabase } from '../database';
import {
  executionEvents,
  executionEvidence,
  executionItemStates,
  executionNotes,
  executions,
} from '../schema';
import type { SnapshotCodec } from '../SnapshotCodec';

type ExecutionRow = typeof executions.$inferSelect;

export class DrizzleExecutionRepository implements ExecutionRepository {
  constructor(
    private readonly db: AppDatabase,
    private readonly codec: SnapshotCodec,
  ) {}

  async findById(id: string): Promise<ExecutionLog | null> {
    const row = this.db.select().from(executions).where(eq(executions.id, id)).get();
    if (!row) return null;

    const states = this.db
      .select()
      .from(executionItemStates)
      .where(eq(executionItemStates.executionId, id))
      .all();
    const notes = this.db
      .select()
      .from(executionNotes)
      .where(eq(executionNotes.executionId, id))
      .orderBy(asc(executionNotes.createdAt))
      .all();
    const events = this.db
      .select()
      .from(executionEvents)
      .where(eq(executionEvents.executionId, id))
      .orderBy(asc(executionEvents.seq))
      .all();
    const evidence = this.db
      .select({
        id: executionEvidence.id,
        itemId: executionEvidence.itemId,
        fileName: executionEvidence.fileName,
        contentType: executionEvidence.contentType,
        size: executionEvidence.size,
        createdAt: executionEvidence.createdAt,
      })
      .from(executionEvidence)
      .where(eq(executionEvidence.executionId, id))
      .orderBy(asc(executionEvidence.createdAt))
      .all();

    return ExecutionLog.restore({
      id: row.id,
      profileId: row.profileId,
      snapshot: this.codec.decode(row.snapshotJson),
      asset: {
        hostname: row.hostname,
        assetTag: row.assetTag,
        serialNumber: row.serialNumber,
        model: row.model,
      },
      technician: row.technician,
      status: row.status,
      itemStates: new Map<string, ItemState>(
        states.map((s) => [
          s.itemId,
          {
            itemId: s.itemId,
            checked: s.checked,
            answerOptionId: s.answerOptionId,
            inputValue: s.inputValue,
            notApplicableReason: s.notApplicableReason,
            updatedAt: s.updatedAt,
          },
        ]),
      ),
      notes: notes.map((n) => ({
        id: n.id,
        text: n.text,
        itemId: n.itemId,
        createdAt: n.createdAt,
      })),
      evidence,
      events: events.map((e) => ({
        seq: e.seq,
        type: e.type as ExecutionLog['snapshotState']['events'][number]['type'],
        itemId: e.itemId,
        detail: e.detail,
        at: e.at,
      })),
      startedAt: row.startedAt,
      finishedAt: row.finishedAt,
      completedWithPending: row.completedWithPending,
      closingNote: row.closingNote,
      abortReason: row.abortReason,
    });
  }

  async save(
    execution: ExecutionLog,
    evidenceChange?: { kind: 'add'; id: string; data: Uint8Array } | { kind: 'remove'; id: string },
  ): Promise<void> {
    const s = execution.snapshotState;
    const percent = execution.evaluate().progress.percent;

    this.db.transaction((tx) => {
      const exists = tx
        .select({ id: executions.id })
        .from(executions)
        .where(eq(executions.id, s.id))
        .get();
      const mutable = {
        status: s.status,
        percent,
        completedWithPending: s.completedWithPending,
        closingNote: s.closingNote,
        abortReason: s.abortReason,
        finishedAt: s.finishedAt,
      };

      if (exists) {
        tx.update(executions).set(mutable).where(eq(executions.id, s.id)).run();
      } else {
        // Snapshot é gravado apenas na criação: é imutável.
        tx.insert(executions)
          .values({
            id: s.id,
            profileId: s.profileId,
            profileVersion: s.snapshot.version,
            profileName: s.snapshot.name,
            snapshotJson: this.codec.encode(s.snapshot),
            hostname: s.asset.hostname,
            assetTag: s.asset.assetTag,
            serialNumber: s.asset.serialNumber,
            model: s.asset.model,
            technician: s.technician,
            startedAt: s.startedAt,
            ...mutable,
          })
          .run();
      }

      for (const state of s.itemStates.values()) {
        const values = {
          executionId: s.id,
          itemId: state.itemId,
          checked: state.checked,
          answerOptionId: state.answerOptionId,
          inputValue: state.inputValue,
          notApplicableReason: state.notApplicableReason,
          updatedAt: state.updatedAt,
        };
        tx.insert(executionItemStates)
          .values(values)
          .onConflictDoUpdate({
            target: [executionItemStates.executionId, executionItemStates.itemId],
            set: { ...values, executionId: undefined, itemId: undefined },
          })
          .run();
      }

      if (s.notes.length > 0) {
        tx.insert(executionNotes)
          .values(
            s.notes.map((n) => ({
              id: n.id,
              executionId: s.id,
              itemId: n.itemId,
              text: n.text,
              createdAt: n.createdAt,
            })),
          )
          .onConflictDoNothing()
          .run();
      }

      if (s.events.length > 0) {
        // Trilha de auditoria: somente inserção, nunca atualização.
        tx.insert(executionEvents)
          .values(
            s.events.map((e) => ({
              executionId: s.id,
              seq: e.seq,
              type: e.type,
              itemId: e.itemId,
              detail: e.detail,
              at: e.at,
            })),
          )
          .onConflictDoNothing()
          .run();
      }

      if (evidenceChange?.kind === 'add') {
        const evidence = s.evidence.find((file) => file.id === evidenceChange.id);
        if (!evidence) throw new Error('A evidência adicionada não está no estado do atendimento.');
        tx.insert(executionEvidence)
          .values({
            ...evidence,
            executionId: s.id,
            data: Buffer.from(evidenceChange.data),
          })
          .run();
      } else if (evidenceChange?.kind === 'remove') {
        tx.delete(executionEvidence)
          .where(
            and(
              eq(executionEvidence.executionId, s.id),
              eq(executionEvidence.id, evidenceChange.id),
            ),
          )
          .run();
      }
    });
  }

  async findEvidence(executionId: string, evidenceId: string) {
    const row = this.db
      .select()
      .from(executionEvidence)
      .where(
        and(eq(executionEvidence.executionId, executionId), eq(executionEvidence.id, evidenceId)),
      )
      .get();
    if (!row) return null;
    return {
      evidence: {
        id: row.id,
        itemId: row.itemId,
        fileName: row.fileName,
        contentType: row.contentType,
        size: row.size,
        createdAt: row.createdAt,
      },
      data: row.data,
    };
  }

  async listDashboardFacts(finishedSince: Date): Promise<ExecutionFact[]> {
    return this.db
      .select({
        profileId: executions.profileId,
        profileName: executions.profileName,
        status: executions.status,
        startedAt: executions.startedAt,
        finishedAt: executions.finishedAt,
        completedWithPending: executions.completedWithPending,
      })
      .from(executions)
      .where(or(eq(executions.status, 'in_progress'), gte(executions.finishedAt, finishedSince)))
      .all()
      .map(toFact);
  }

  async listSummaries(filter: ExecutionFilter): Promise<ExecutionSummary[]> {
    const conditions: SQL[] = [];
    if (filter.profileId) conditions.push(eq(executions.profileId, filter.profileId));
    if (filter.status) conditions.push(eq(executions.status, filter.status));
    if (filter.search) {
      const term = `%${filter.search.replace(/[%_]/g, '')}%`;
      const match = or(
        like(executions.hostname, term),
        like(executions.assetTag, term),
        like(executions.serialNumber, term),
        like(executions.profileName, term),
      );
      if (match) conditions.push(match);
    }

    const rows = this.db
      .select()
      .from(executions)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(executions.startedAt))
      .limit(filter.limit)
      .all();

    return rows.map(toSummary);
  }

  async countByProfile(profileId: string): Promise<number> {
    const row = this.db
      .select({ value: count() })
      .from(executions)
      .where(eq(executions.profileId, profileId))
      .get();
    return row?.value ?? 0;
  }
}

function toFact(row: Pick<ExecutionRow, keyof ExecutionFact>): ExecutionFact {
  return { ...row };
}

function toSummary(row: ExecutionRow): ExecutionSummary {
  return {
    id: row.id,
    profileId: row.profileId,
    profileName: row.profileName,
    profileVersion: row.profileVersion,
    asset: {
      hostname: row.hostname,
      assetTag: row.assetTag,
      serialNumber: row.serialNumber,
      model: row.model,
    },
    technician: row.technician,
    status: row.status,
    percent: row.percent,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
  };
}
