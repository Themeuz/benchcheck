import { and, asc, count, eq } from 'drizzle-orm';
import type { UserRepository } from '../../../application/ports';
import { DomainError, UserAccount } from '../../../domain';
import type { AppDatabase } from '../database';
import { users } from '../schema';
import type { WriteQueue } from '../WriteQueue';

type UserRow = typeof users.$inferSelect;

const EMAIL_TAKEN = 'Já existe uma conta com este e-mail.';

/** Procura a violação do índice único de e-mail em toda a cadeia de erros. */
function isEmailConflict(error: unknown): boolean {
  for (let e: unknown = error; e instanceof Error; e = e.cause)
    if (/UNIQUE constraint failed: users\.email/.test(e.message)) return true;
  return false;
}

export class DrizzleUserRepository implements UserRepository {
  constructor(
    private readonly db: AppDatabase,
    private readonly writes: WriteQueue,
  ) {}

  async findById(id: string): Promise<UserAccount | null> {
    const row = await this.db.select().from(users).where(eq(users.id, id)).get();
    return row ? toAccount(row) : null;
  }

  async findByEmail(email: string): Promise<UserAccount | null> {
    const row = await this.db.select().from(users).where(eq(users.email, email)).get();
    return row ? toAccount(row) : null;
  }

  async list(): Promise<UserAccount[]> {
    const rows = await this.db.select().from(users).orderBy(asc(users.name)).all();
    return rows.map(toAccount);
  }

  async countActiveAdmins(): Promise<number> {
    const row = await this.db
      .select({ value: count() })
      .from(users)
      .where(and(eq(users.role, 'admin'), eq(users.status, 'active')))
      .get();
    return row?.value ?? 0;
  }

  async hasAny(): Promise<boolean> {
    const row = await this.db.select({ id: users.id }).from(users).limit(1).get();
    return row !== undefined;
  }

  async save(user: UserAccount): Promise<void> {
    const row: UserRow = { ...user.snapshotState };
    try {
      await this.writes.run(() =>
        this.db
          .insert(users)
          .values(row)
          .onConflictDoUpdate({
            target: users.id,
            set: { ...row, id: undefined, createdAt: undefined },
          })
          .run(),
      );
    } catch (error) {
      if (isEmailConflict(error)) throw DomainError.conflict(EMAIL_TAKEN);
      throw error;
    }
  }
}

function toAccount(row: UserRow): UserAccount {
  return UserAccount.restore({ ...row });
}
