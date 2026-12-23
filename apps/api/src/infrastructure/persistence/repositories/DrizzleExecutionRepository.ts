import { and, asc, count, desc, eq, gte, isNotNull, isNull, like, or, type SQL } from 'drizzle-orm';
import { ExecutionLog, type ExecutionFact, type ItemState } from '../../../domain';
import type {
  EvidenceChange,
  EvidenceFileStore,
  ExecutionFilter,
  ExecutionRepository,
  ExecutionSummary,
} from '../../../application/ports';
import type { AppDatabase } from '../database';
import type { WriteQueue } from '../WriteQueue';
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
    private readonly writes: WriteQueue,
    /** Sem armazenamento externo, a foto vai para a coluna `data` do banco. */
    private readonly files: EvidenceFileStore | null = null,
  ) {}

  /** Uma pasta por atendimento; o id da foto já é único. */
  private static evidenceKey(executionId: string, evidenceId: string) {
    return `evidence/${executionId}/${evidenceId}`;
  }

  async findById(id: string): Promise<ExecutionLog | null> {
    const row = await this.db.select().from(executions).where(eq(executions.id, id)).get();
    if (!row) return null;

    const [states, notes, events, evidence] = await Promise.all([
      this.db
        .select()
        .from(executionItemStates)
        .where(eq(executionItemStates.executionId, id))
        .all(),
      this.db
        .select()
        .from(executionNotes)
        .where(eq(executionNotes.executionId, id))
        .orderBy(asc(executionNotes.createdAt))
        .all(),
      this.db
        .select()
        .from(executionEvents)
        .where(eq(executionEvents.executionId, id))
        .orderBy(asc(executionEvents.seq))
        .all(),
      this.db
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
        .all(),
    ]);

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
        actorId: e.actorId,
      })),
      startedAt: row.startedAt,
      finishedAt: row.finishedAt,
      completedWithPending: row.completedWithPending,
      closingNote: row.closingNote,
      abortReason: row.abortReason,
      createdBy: row.createdBy,
      deletedAt: row.deletedAt,
      deletedBy: row.deletedBy,
    });
  }

  async save(execution: ExecutionLog, evidenceChange?: EvidenceChange): Promise<void> {
    const s = execution.snapshotState;
    const percent = execution.evaluate().progress.percent;

    // Foto nova vai primeiro para o armazenamento externo; se o banco falhar depois, ela é apagada.
    let storedKey: string | null = null;
    if (evidenceChange?.kind === 'add' && this.files) {
      const evidence = s.evidence.find((file) => file.id === evidenceChange.id);
      if (!evidence) throw new Error('A evidência adicionada não está no estado do atendimento.');
      storedKey = DrizzleExecutionRepository.evidenceKey(s.id, evidence.id);
      await this.files.put(storedKey, evidenceChange.data, evidence.contentType);
    }
    let removedKey: string | null = null;

    try {
      await this.writeExecution(s, percent, evidenceChange, storedKey, (key) => {
        removedKey = key;
      });
    } catch (error) {
      if (storedKey) await this.files?.remove(storedKey).catch(() => undefined);
      throw error;
    }
    // Só depois do commit: se falhar, sobra um arquivo sem uso, mas nenhuma foto some do atendimento.
    if (removedKey) await this.files?.remove(removedKey).catch(() => undefined);
  }

  private async writeExecution(
    s: ExecutionLog['snapshotState'],
    percent: number,
    evidenceChange: EvidenceChange | undefined,
    storedKey: string | null,
    onRemovedKey: (key: string) => void,
  ): Promise<void> {
    await this.writes.run(() =>
      this.db.transaction(async (tx) => {
        const exists = await tx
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
          deletedAt: s.deletedAt,
          deletedBy: s.deletedBy,
        };

        if (exists) {
          await tx.update(executions).set(mutable).where(eq(executions.id, s.id)).run();
        } else {
          // Snapshot é gravado apenas na criação: é imutável.
          await tx
            .insert(executions)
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
              createdBy: s.createdBy,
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
          await tx
            .insert(executionItemStates)
            .values(values)
            .onConflictDoUpdate({
              target: [executionItemStates.executionId, executionItemStates.itemId],
              set: { ...values, executionId: undefined, itemId: undefined },
            })
            .run();
        }

        if (s.notes.length > 0) {
          await tx
            .insert(executionNotes)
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
          await tx
            .insert(executionEvents)
            .values(
              s.events.map((e) => ({
                executionId: s.id,
                seq: e.seq,
                type: e.type,
                itemId: e.itemId,
                detail: e.detail,
                at: e.at,
                actorId: e.actorId,
              })),
            )
            .onConflictDoNothing()
            .run();
        }

        if (evidenceChange?.kind === 'add') {
          const evidence = s.evidence.find((file) => file.id === evidenceChange.id);
          if (!evidence)
            throw new Error('A evidência adicionada não está no estado do atendimento.');
          await tx
            .insert(executionEvidence)
            .values({
              ...evidence,
              executionId: s.id,
              data: storedKey ? null : Buffer.from(evidenceChange.data),
              storageKey: storedKey,
            })
            .run();
        } else if (evidenceChange?.kind === 'remove') {
          const removed = await tx
            .select({ storageKey: executionEvidence.storageKey })
            .from(executionEvidence)
            .where(
              and(
                eq(executionEvidence.executionId, s.id),
                eq(executionEvidence.id, evidenceChange.id),
              ),
            )
            .get();
          if (removed?.storageKey) onRemovedKey(removed.storageKey);
          await tx
            .delete(executionEvidence)
            .where(
              and(
                eq(executionEvidence.executionId, s.id),
                eq(executionEvidence.id, evidenceChange.id),
              ),
            )
            .run();
        }
      }),
    );
  }

  async findEvidence(executionId: string, evidenceId: string) {
    const row = await this.db
      .select()
      .from(executionEvidence)
      .where(
        and(eq(executionEvidence.executionId, executionId), eq(executionEvidence.id, evidenceId)),
      )
      .get();
    if (!row) return null;
    const data = row.storageKey
      ? await this.readStoredEvidence(row.storageKey)
      : (row.data ?? null);
    if (!data) return null;
    return {
      evidence: {
        id: row.id,
        itemId: row.itemId,
        fileName: row.fileName,
        contentType: row.contentType,
        size: row.size,
        createdAt: row.createdAt,
      },
      data,
    };
  }

  private async readStoredEvidence(key: string): Promise<Uint8Array | null> {
    if (!this.files) {
      throw new Error(
        'Esta foto está no armazenamento externo, mas ele não está configurado (BLOB_READ_WRITE_TOKEN).',
      );
    }
    return this.files.get(key);
  }

  async listDashboardFacts(finishedSince: Date): Promise<ExecutionFact[]> {
    const rows = await this.db
      .select({
        profileId: executions.profileId,
        profileName: executions.profileName,
        status: executions.status,
        startedAt: executions.startedAt,
        finishedAt: executions.finishedAt,
        completedWithPending: executions.completedWithPending,
      })
      .from(executions)
      .where(
        and(
          isNull(executions.deletedAt),
          or(eq(executions.status, 'in_progress'), gte(executions.finishedAt, finishedSince)),
        ),
      )
      .all();
    return rows.map(toFact);
  }

  async listSummaries(filter: ExecutionFilter): Promise<ExecutionSummary[]> {
    // A lixeira só aparece quando pedida; as listas comuns nunca mostram excluídos.
    const conditions: SQL[] = [
      filter.deleted ? isNotNull(executions.deletedAt) : isNull(executions.deletedAt),
    ];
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

    const rows = await this.db
      .select()
      .from(executions)
      .where(and(...conditions))
      .orderBy(desc(executions.startedAt))
      .limit(filter.limit)
      .all();

    return rows.map(toSummary);
  }

  async countByProfile(profileId: string): Promise<number> {
    const row = await this.db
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
    deletedAt: row.deletedAt,
  };
}
