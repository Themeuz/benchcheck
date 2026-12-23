import type { AuditEntry, AuditLog } from '../../../application/ports';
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
}
