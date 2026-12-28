import { and, eq } from 'drizzle-orm';
import type { AesGcmSecretCipher } from '../crypto/AesGcmSecretCipher';
import type { DatabaseHandle } from './database';
import { executions, profileVariables, profileVersions } from './schema';

export interface RotationResult {
  /** Segredos recifrados com a chave atual. */
  rotated: number;
  /** Segredos que já estavam na chave atual. */
  alreadyCurrent: number;
}

interface SnapshotVariable {
  key?: string;
  isSecret?: boolean;
  value?: string | null;
}

type Plan =
  | { table: 'profile_variables'; profileId: string; key: string; value: string }
  | { table: 'profile_versions'; profileId: string; version: number; json: string }
  | { table: 'executions'; id: string; json: string };

/**
 * Recifra, com a chave atual, todo segredo que ainda está numa chave anterior: variáveis dos
 * perfis, versões publicadas e cópias congeladas nos atendimentos. Tudo numa só transação:
 * antes de confirmar, relê cada segredo e confere que abre só com a chave atual e que o texto é
 * o mesmo; qualquer falha desfaz tudo. Rodar de novo, com tudo já na chave atual, não grava nada.
 * Nenhum valor secreto entra em mensagens de erro.
 */
export async function rotateSecrets(
  handle: DatabaseHandle,
  cipher: AesGcmSecretCipher,
): Promise<RotationResult> {
  const result: RotationResult = { rotated: 0, alreadyCurrent: 0 };
  const plans: Plan[] = [];
  /** Texto esperado de cada segredo depois da troca, por lugar. */
  const expected = new Map<string, string>();

  const rotateValue = (where: string, envelope: string): string | null => {
    let info;
    try {
      info = cipher.decryptWithInfo(envelope);
    } catch (e) {
      throw new Error(`Segredo ilegível em ${where}: ${e instanceof Error ? e.message : e}`);
    }
    expected.set(where, info.plain);
    if (info.usedCurrentKey) {
      result.alreadyCurrent++;
      return null;
    }
    result.rotated++;
    return cipher.encrypt(info.plain);
  };

  const rotateJson = (where: string, json: string): string | null => {
    const snapshot = JSON.parse(json) as { variables?: SnapshotVariable[] };
    let changed = false;
    for (const v of snapshot.variables ?? []) {
      if (!v.isSecret || !v.value) continue;
      const next = rotateValue(`${where}/${v.key}`, v.value);
      if (next !== null) {
        v.value = next;
        changed = true;
      }
    }
    return changed ? JSON.stringify(snapshot) : null;
  };

  for (const row of await handle.db.select().from(profileVariables)) {
    if (!row.isSecret || !row.value) continue;
    const next = rotateValue(`profile_variables/${row.profileId}/${row.key}`, row.value);
    if (next !== null)
      plans.push({
        table: 'profile_variables',
        profileId: row.profileId,
        key: row.key,
        value: next,
      });
  }
  for (const row of await handle.db.select().from(profileVersions)) {
    const json = rotateJson(`profile_versions/${row.profileId}/v${row.version}`, row.snapshotJson);
    if (json !== null)
      plans.push({
        table: 'profile_versions',
        profileId: row.profileId,
        version: row.version,
        json,
      });
  }
  for (const row of await handle.db.select().from(executions)) {
    const json = rotateJson(`executions/${row.id}`, row.snapshotJson);
    if (json !== null) plans.push({ table: 'executions', id: row.id, json });
  }

  if (plans.length === 0) return result;

  await handle.writes.run(() =>
    handle.db.transaction(async (tx) => {
      for (const plan of plans) {
        if (plan.table === 'profile_variables')
          await tx
            .update(profileVariables)
            .set({ value: plan.value })
            .where(
              and(
                eq(profileVariables.profileId, plan.profileId),
                eq(profileVariables.key, plan.key),
              ),
            );
        else if (plan.table === 'profile_versions')
          await tx
            .update(profileVersions)
            .set({ snapshotJson: plan.json })
            .where(
              and(
                eq(profileVersions.profileId, plan.profileId),
                eq(profileVersions.version, plan.version),
              ),
            );
        else
          await tx
            .update(executions)
            .set({ snapshotJson: plan.json })
            .where(eq(executions.id, plan.id));
      }

      // Conferência dentro da transação: só confirma se tudo abre com a chave atual e o texto não mudou.
      const seen = new Map<string, string>();
      const check = (where: string, envelope: string) => {
        const info = cipher.decryptWithInfo(envelope);
        if (!info.usedCurrentKey) throw new Error(`Segredo ainda na chave anterior em ${where}.`);
        seen.set(where, info.plain);
      };
      const checkJson = (where: string, json: string) => {
        const snapshot = JSON.parse(json) as { variables?: SnapshotVariable[] };
        for (const v of snapshot.variables ?? [])
          if (v.isSecret && v.value) check(`${where}/${v.key}`, v.value);
      };
      for (const row of await tx.select().from(profileVariables))
        if (row.isSecret && row.value)
          check(`profile_variables/${row.profileId}/${row.key}`, row.value);
      for (const row of await tx.select().from(profileVersions))
        checkJson(`profile_versions/${row.profileId}/v${row.version}`, row.snapshotJson);
      for (const row of await tx.select().from(executions))
        checkJson(`executions/${row.id}`, row.snapshotJson);
      for (const [where, plain] of expected)
        if (seen.get(where) !== plain)
          throw new Error(`A conferência após a troca falhou em ${where}; nada foi gravado.`);
    }),
  );
  return result;
}
