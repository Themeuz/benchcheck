import { and, eq, isNull, lt, or } from 'drizzle-orm';
import type { SessionRepository } from '../../../application/ports';
import type { SessionRecord } from '../../../domain';
import type { AppDatabase } from '../database';
import { sessions } from '../schema';
import type { WriteQueue } from '../WriteQueue';

export class DrizzleSessionRepository implements SessionRepository {
  constructor(
    private readonly db: AppDatabase,
    private readonly writes: WriteQueue,
  ) {}

  async create(session: SessionRecord): Promise<void> {
    await this.writes.run(() =>
      this.db
        .insert(sessions)
        .values({ ...session })
        .run(),
    );
  }

  async findByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    const row = await this.db
      .select()
      .from(sessions)
      .where(eq(sessions.tokenHash, tokenHash))
      .get();
    return row ?? null;
  }

  async touch(tokenHash: string, at: Date): Promise<void> {
    await this.writes.run(() =>
      this.db
        .update(sessions)
        .set({ lastSeenAt: at })
        .where(eq(sessions.tokenHash, tokenHash))
        .run(),
    );
  }

  async revoke(tokenHash: string, at: Date): Promise<void> {
    await this.writes.run(() =>
      this.db
        .update(sessions)
        .set({ revokedAt: at })
        .where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt)))
        .run(),
    );
  }

  async revokeAllForUser(userId: string, at: Date): Promise<void> {
    await this.writes.run(() =>
      this.db
        .update(sessions)
        .set({ revokedAt: at })
        .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
        .run(),
    );
  }

  async deleteStale(before: Date): Promise<void> {
    await this.writes.run(() =>
      this.db
        .delete(sessions)
        .where(or(lt(sessions.expiresAt, before), lt(sessions.revokedAt, before)))
        .run(),
    );
  }
}
