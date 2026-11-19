import type { ProfileSnapshot, ProfileVariable } from '../../domain';
import type { SecretCipher } from '../crypto/AesGcmSecretCipher';

/**
 * Serializa snapshots de perfil em JSON garantindo que valores secretos
 * nunca sejam gravados em texto puro.
 */
export class SnapshotCodec {
  constructor(private readonly cipher: SecretCipher) {}

  encode(snapshot: ProfileSnapshot): string {
    return JSON.stringify({
      ...snapshot,
      variables: snapshot.variables.map((v) => this.encodeVariableValue(v)),
    });
  }

  decode(json: string): ProfileSnapshot {
    const raw = JSON.parse(json) as ProfileSnapshot;
    return { ...raw, variables: raw.variables.map((v) => this.decodeVariableValue(v)) };
  }

  encodeVariableValue(v: ProfileVariable): ProfileVariable {
    return v.isSecret && v.value ? { ...v, value: this.cipher.encrypt(v.value) } : v;
  }

  decodeVariableValue(v: ProfileVariable): ProfileVariable {
    return v.isSecret && v.value ? { ...v, value: this.cipher.decrypt(v.value) } : v;
  }
}
