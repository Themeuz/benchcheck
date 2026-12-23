import { asc, desc, eq, inArray, ne } from 'drizzle-orm';
import {
  CompanyProfile,
  type ChecklistCategory,
  type ChecklistItem,
  type Condition,
  type ProfileSnapshot,
  type ProfileVariable,
} from '../../../domain';
import type { ProfileRepository } from '../../../application/ports';
import type { AppDatabase } from '../database';
import type { WriteQueue } from '../WriteQueue';
import {
  checklistCategories,
  checklistItems,
  profileVariables,
  profileVersions,
  profiles,
} from '../schema';
import type { SnapshotCodec } from '../SnapshotCodec';

type ProfileRow = typeof profiles.$inferSelect;
type ItemRow = typeof checklistItems.$inferSelect;

export class DrizzleProfileRepository implements ProfileRepository {
  constructor(
    private readonly db: AppDatabase,
    private readonly codec: SnapshotCodec,
    private readonly writes: WriteQueue,
  ) {}

  async findById(id: string): Promise<CompanyProfile | null> {
    const row = await this.db.select().from(profiles).where(eq(profiles.id, id)).get();
    if (!row) return null;
    return (await this.hydrate([row]))[0] ?? null;
  }

  async list({ includeArchived }: { includeArchived: boolean }): Promise<CompanyProfile[]> {
    const rows = await this.db
      .select()
      .from(profiles)
      .where(includeArchived ? undefined : ne(profiles.status, 'archived'))
      .orderBy(asc(profiles.name))
      .all();
    return this.hydrate(rows);
  }

  async save(profile: CompanyProfile, publishedSnapshot?: ProfileSnapshot): Promise<void> {
    const state = profile.snapshotState;
    const { content } = state;

    await this.writes.run(() =>
      this.db.transaction(async (tx) => {
        const row = {
          id: state.id,
          name: content.name,
          description: content.description,
          status: state.status,
          version: state.version,
          hasUnpublishedChanges: state.hasUnpublishedChanges,
          createdAt: state.createdAt,
          updatedAt: state.updatedAt,
        };
        await tx
          .insert(profiles)
          .values(row)
          .onConflictDoUpdate({
            target: profiles.id,
            set: { ...row, id: undefined, createdAt: undefined },
          })
          .run();

        // O conteúdo é um documento: substituímos filhos de forma atômica.
        await tx.delete(profileVariables).where(eq(profileVariables.profileId, state.id)).run();
        await tx.delete(checklistItems).where(eq(checklistItems.profileId, state.id)).run();
        await tx
          .delete(checklistCategories)
          .where(eq(checklistCategories.profileId, state.id))
          .run();

        if (content.variables.length > 0) {
          await tx
            .insert(profileVariables)
            .values(
              content.variables.map((v, position) => ({
                profileId: state.id,
                ...this.codec.encodeVariableValue(v),
                position,
              })),
            )
            .run();
        }

        for (const [position, category] of content.categories.entries()) {
          await tx
            .insert(checklistCategories)
            .values({
              profileId: state.id,
              id: category.id,
              title: category.title,
              icon: category.icon,
              position,
            })
            .run();
          if (category.items.length > 0) {
            await tx
              .insert(checklistItems)
              .values(
                category.items.map((item, itemPosition) =>
                  toItemRow(state.id, category.id, itemPosition, item),
                ),
              )
              .run();
          }
        }

        if (publishedSnapshot) {
          await tx
            .insert(profileVersions)
            .values({
              profileId: state.id,
              version: publishedSnapshot.version,
              snapshotJson: this.codec.encode(publishedSnapshot),
              publishedAt: state.updatedAt,
            })
            .run();
        }
      }),
    );
  }

  async delete(id: string): Promise<void> {
    await this.writes.run(() => this.db.delete(profiles).where(eq(profiles.id, id)).run());
  }

  async findLatestVersion(profileId: string): Promise<ProfileSnapshot | null> {
    const row = await this.db
      .select()
      .from(profileVersions)
      .where(eq(profileVersions.profileId, profileId))
      .orderBy(desc(profileVersions.version))
      .limit(1)
      .get();
    return row ? this.codec.decode(row.snapshotJson) : null;
  }

  /* ------------------------------------------------------------------ */

  private async hydrate(rows: ProfileRow[]): Promise<CompanyProfile[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);

    const [variables, categories, items] = await Promise.all([
      this.db
        .select()
        .from(profileVariables)
        .where(inArray(profileVariables.profileId, ids))
        .orderBy(asc(profileVariables.position))
        .all(),
      this.db
        .select()
        .from(checklistCategories)
        .where(inArray(checklistCategories.profileId, ids))
        .orderBy(asc(checklistCategories.position))
        .all(),
      this.db
        .select()
        .from(checklistItems)
        .where(inArray(checklistItems.profileId, ids))
        .orderBy(asc(checklistItems.position))
        .all(),
    ]);

    return rows.map((row) => {
      const vars: ProfileVariable[] = variables
        .filter((v) => v.profileId === row.id)
        .map((v) =>
          this.codec.decodeVariableValue({
            key: v.key,
            label: v.label,
            value: v.value,
            isSecret: v.isSecret,
          }),
        );

      const cats: ChecklistCategory[] = categories
        .filter((c) => c.profileId === row.id)
        .map((c) => ({
          id: c.id,
          title: c.title,
          icon: c.icon,
          items: items
            .filter((i) => i.profileId === row.id && i.categoryId === c.id)
            .map(fromItemRow),
        }));

      return CompanyProfile.restore({
        id: row.id,
        status: row.status,
        version: row.version,
        hasUnpublishedChanges: row.hasUnpublishedChanges,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        content: {
          name: row.name,
          description: row.description,
          variables: vars,
          categories: cats,
        },
      });
    });
  }
}

function toItemRow(profileId: string, categoryId: string, position: number, item: ChecklistItem) {
  return {
    profileId,
    categoryId,
    position,
    id: item.id,
    kind: item.kind,
    title: item.title,
    instructions: item.instructions,
    severity: item.severity,
    isGate: item.isGate,
    optionsJson: JSON.stringify(item.options),
    inputJson: item.input ? JSON.stringify(item.input) : null,
    visibleWhenJson: item.visibleWhen ? JSON.stringify(item.visibleWhen) : null,
    attachmentsJson: JSON.stringify(item.attachments),
  };
}

function fromItemRow(row: ItemRow): ChecklistItem {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    instructions: row.instructions,
    severity: row.severity,
    isGate: row.isGate,
    options: JSON.parse(row.optionsJson) as ChecklistItem['options'],
    input: row.inputJson ? (JSON.parse(row.inputJson) as ChecklistItem['input']) : null,
    visibleWhen: row.visibleWhenJson ? (JSON.parse(row.visibleWhenJson) as Condition) : null,
    attachments: JSON.parse(row.attachmentsJson) as ChecklistItem['attachments'],
  };
}
