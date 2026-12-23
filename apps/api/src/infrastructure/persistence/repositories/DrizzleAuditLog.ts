import { and, desc, eq, lt, type SQL } from 'drizzle-orm';
import type { AuditEntry, AuditFilter, AuditLog, AuditRecord } from '../../../application/ports';
import type { AppDatabase } from '../database';
import { auditLog } from '../schema';
import type { WriteQueue } from '../WriteQueue';

/** Grava na trilha de auditoria. O banco recusa UPDATE e DELETE nessa tabela (gatilhos). */
export class DrizzleAuditLog implements AuditLog {
  constructor(
    private readonly db: AppDatabase,
    private readonly writes: WriteQueue,
  ) {}

  async append(entry: AuditEntry, at: Date): Promise<void> {
    await this.writes.run(() =>
      this.db
        .insert(auditLog)
        .values({
          at,
          actorId: entry.actorId,
          action: entry.action,
          targetType: entry.targetType,
          targetId: entry.targetId,
          detail: entry.detail ? JSON.stringify(entry.detail) : null,
        })
        .run(),
    );
  }

  async list(filter: AuditFilter): Promise<AuditRecord[]> {
    const conditions: SQL[] = [];
    if (filter.beforeId !== undefined) conditions.push(lt(auditLog.id, filter.beforeId));
    if (filter.targetType) conditions.push(eq(auditLog.targetType, filter.targetType));
    if (filter.targetId) conditions.push(eq(auditLog.targetId, filter.targetId));
    const rows = await this.db
      .select()
      .from(auditLog)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(auditLog.id))
      .limit(filter.limit)
      .all();
    return rows.map((r) => ({
      id: r.id,
      at: r.at,
      actorId: r.actorId,
      action: r.action,
      targetType: r.targetType as AuditEntry['targetType'],
      targetId: r.targetId,
      detail: r.detail ? (JSON.parse(r.detail) as Record<string, unknown>) : undefined,
    }));
  }
}
