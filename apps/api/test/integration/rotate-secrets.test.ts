import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AesGcmSecretCipher } from '../../src/infrastructure/crypto/AesGcmSecretCipher';
import type { DatabaseHandle } from '../../src/infrastructure/persistence/database';
import { SnapshotCodec } from '../../src/infrastructure/persistence/SnapshotCodec';
import { rotateSecrets } from '../../src/infrastructure/persistence/rotateSecrets';
import {
  executions,
  profileVariables,
  profileVersions,
} from '../../src/infrastructure/persistence/schema';
import { createTestApp, nextIp, sampleDocument, type TestApp } from './helpers';

const oldKey = AesGcmSecretCipher.generateKey();
const newKey = AesGcmSecretCipher.generateKey();
const SECRET = 'S3nh@Forte!'; // valor secreto de sampleDocument()

let t: TestApp;
let profileId: string;
let executionId: string;
const handle = () => ({ db: t.db, writes: t.writes, close: () => undefined }) as DatabaseHandle;

const call = (method: string, url: string, payload?: unknown) =>
  t.app.inject({
    method: method as 'GET',
    url,
    remoteAddress: nextIp(),
    ...(payload === undefined ? {} : { payload: payload as object }),
  });

/** Todo envelope `enc:v1:` que aparece nas três tabelas. */
async function envelopes(): Promise<string[]> {
  const found: string[] = [];
  const grab = (text: string) =>
    found.push(...(text.match(/enc:v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+/g) ?? []));
  for (const r of await t.db.select().from(profileVariables)) grab(r.value);
  for (const r of await t.db.select().from(profileVersions)) grab(r.snapshotJson);
  for (const r of await t.db.select().from(executions)) grab(r.snapshotJson);
  return found;
}

beforeEach(async () => {
  t = await createTestApp({}, { cipher: new AesGcmSecretCipher(oldKey) });
  const profile = (await call('POST', '/api/profiles', sampleDocument())).json();
  profileId = profile.id;
  await call('POST', `/api/profiles/${profileId}/publish`);
  executionId = (
    await call('POST', '/api/executions', { profileId, asset: { hostname: 'NB-010' } })
  ).json().id;
});
afterEach(() => t.close());

describe('troca da MASTER_KEY', () => {
  it('recifra variáveis, versões publicadas e atendimentos, e o texto continua o mesmo', async () => {
    const before = await envelopes();
    expect(before).toHaveLength(3);

    const rotating = new AesGcmSecretCipher(newKey, [oldKey]);
    expect(await rotateSecrets(handle(), rotating)).toEqual({ rotated: 3, alreadyCurrent: 0 });

    const after = await envelopes();
    expect(after).toHaveLength(3);
    const onlyNew = new AesGcmSecretCipher(newKey);
    for (const envelope of after) expect(onlyNew.decrypt(envelope)).toBe(SECRET);
    const onlyOld = new AesGcmSecretCipher(oldKey);
    for (const envelope of after) expect(() => onlyOld.decrypt(envelope)).toThrow();
    for (const envelope of before) expect(after).not.toContain(envelope);
  });

  it('é repetível: com tudo na chave atual, não grava nada', async () => {
    const rotating = new AesGcmSecretCipher(newKey, [oldKey]);
    await rotateSecrets(handle(), rotating);
    const snapshot = await envelopes();
    expect(await rotateSecrets(handle(), rotating)).toEqual({ rotated: 0, alreadyCurrent: 3 });
    expect(await envelopes()).toEqual(snapshot);
  });

  it('retoma depois de uma troca pela metade (parte já na chave nova)', async () => {
    // Uma versão publicada nova, já cifrada com a chave nova, ao lado de dados na chave antiga.
    const rotating = new AesGcmSecretCipher(newKey, [oldKey]);
    await t.db
      .update(profileVariables)
      .set({ value: rotating.encrypt(SECRET) })
      .where(and(eq(profileVariables.profileId, profileId), eq(profileVariables.isSecret, true)));
    expect(await rotateSecrets(handle(), rotating)).toEqual({ rotated: 2, alreadyCurrent: 1 });
  });

  it('sem a chave antiga, recusa e não grava nada (tudo ou nada)', async () => {
    const before = await envelopes();
    // Um segredo corrompido no meio do caminho derruba a troca inteira.
    const [version] = await t.db.select().from(profileVersions);
    await t.db
      .update(profileVersions)
      .set({ snapshotJson: version!.snapshotJson.replace(/enc:v1:[^"]+/, 'enc:v1:AAAA:AAAA:AAAA') })
      .where(eq(profileVersions.profileId, version!.profileId));
    const damaged = await envelopes();

    const rotating = new AesGcmSecretCipher(newKey, [oldKey]);
    await expect(rotateSecrets(handle(), rotating)).rejects.toThrow(/ilegível em profile_versions/);
    expect(await envelopes()).toEqual(damaged);
    expect(damaged).not.toEqual(before);
    const variables = await t.db.select().from(profileVariables);
    const secret = variables.find((v) => v.isSecret)!;
    expect(new AesGcmSecretCipher(oldKey).decrypt(secret.value)).toBe(SECRET);
  });

  it('o erro nunca traz o valor do segredo nem a chave', async () => {
    const wrongKeys = new AesGcmSecretCipher(AesGcmSecretCipher.generateKey(), []);
    const error = await rotateSecrets(handle(), wrongKeys).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).not.toContain(SECRET);
    expect(message).not.toContain(oldKey);
    expect(message).not.toContain('enc:v1');
  });

  it('o sistema lê os segredos antes e depois da troca com a configuração da troca', async () => {
    const codec = new SnapshotCodec(new AesGcmSecretCipher(newKey, [oldKey]));
    const secretOf = async () => {
      const [row] = await t.db.select().from(executions).where(eq(executions.id, executionId));
      return codec.decode(row!.snapshotJson).variables.find((v) => v.isSecret)!.value;
    };
    expect(await secretOf()).toBe(SECRET);
    await rotateSecrets(handle(), new AesGcmSecretCipher(newKey, [oldKey]));
    expect(await secretOf()).toBe(SECRET);
    // Depois de concluída a troca, a chave nova sozinha basta.
    const alone = new SnapshotCodec(new AesGcmSecretCipher(newKey));
    const [row] = await t.db.select().from(executions).where(eq(executions.id, executionId));
    expect(alone.decode(row!.snapshotJson).variables.find((v) => v.isSecret)!.value).toBe(SECRET);
  });
});
