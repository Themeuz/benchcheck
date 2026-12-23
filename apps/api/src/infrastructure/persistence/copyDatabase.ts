import { count, getTableName, sql } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { DatabaseHandle } from './database';
import * as schema from './schema';

/**
 * Todas as tabelas, na ordem das chaves estrangeiras (quem é referenciado vem antes).
 * O teste confere que nenhuma tabela do schema ficou de fora.
 */
export const COPY_ORDER: readonly SQLiteTable[] = [
  schema.users,
  schema.profiles,
  schema.profileVariables,
  schema.checklistCategories,
  schema.checklistItems,
  schema.profileVersions,
  schema.executions,
  schema.executionItemStates,
  schema.executionNotes,
  schema.executionEvidence,
  schema.executionEvents,
  schema.sessions,
  schema.auditLog,
];

export interface CopyOptions {
  /**
   * Para o backup: traz para dentro da cópia as fotos que estão no armazenamento externo,
   * deixando o arquivo completo e independente do Vercel Blob.
   */
  readStoredEvidence?: (key: string) => Promise<Uint8Array | null>;
  onProgress?: (table: string, copied: number) => void;
}

export interface CopyResult {
  rows: Record<string, number>;
  /** Fotos com chave externa que não puderam ser trazidas (ficam só com a chave). */
  photosNotInlined: number;
}

/** Linhas por lote. Fotos vão uma a uma: cada uma pode ter alguns MB. */
const batchSize = (table: SQLiteTable) => (table === schema.executionEvidence ? 1 : 100);

/** Quantas linhas o banco tem, somando todas as tabelas do sistema. */
export async function countRows(handle: DatabaseHandle): Promise<number> {
  let total = 0;
  for (const table of COPY_ORDER) {
    const [row] = await handle.db.select({ n: count() }).from(table);
    total += row?.n ?? 0;
  }
  return total;
}

/**
 * Copia todos os dados de um banco para outro já migrado e vazio (recusa se tiver dados,
 * para nunca misturar nem sobrescrever). Os segredos seguem cifrados como estão: o destino
 * precisa da mesma MASTER_KEY. As gravações passam pela fila do destino.
 */
export async function copyDatabase(
  source: DatabaseHandle,
  target: DatabaseHandle,
  options: CopyOptions = {},
): Promise<CopyResult> {
  if ((await countRows(target)) > 0) {
    throw new Error('O banco de destino já tem dados. A cópia só é feita para um banco vazio.');
  }

  const result: CopyResult = { rows: {}, photosNotInlined: 0 };
  for (const table of COPY_ORDER) {
    const name = getTableName(table);
    const size = batchSize(table);
    let copied = 0;
    for (let offset = 0; ; offset += size) {
      // rowid dá uma ordem estável para paginar.
      const rows = (await source.db
        .select()
        .from(table)
        .orderBy(sql`rowid`)
        .limit(size)
        .offset(offset)) as Record<string, unknown>[];
      if (rows.length === 0) break;

      if (table === schema.executionEvidence && options.readStoredEvidence) {
        for (const row of rows) {
          if (typeof row.storageKey !== 'string') continue;
          const data = await options.readStoredEvidence(row.storageKey);
          if (data) {
            row.data = Buffer.from(data);
            row.storageKey = null;
          } else result.photosNotInlined++;
        }
      }

      await target.writes.run(() =>
        target.db.transaction(async (tx) => {
          await tx
            .insert(table)
            .values(rows as never[])
            .run();
        }),
      );
      copied += rows.length;
      options.onProgress?.(name, copied);
    }
    result.rows[name] = copied;
  }
  return result;
}
