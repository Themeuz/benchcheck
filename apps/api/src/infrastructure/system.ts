import { randomInt, randomUUID } from 'node:crypto';
import type { Clock, IdGenerator, SecureRandom } from '../application/ports';

export const systemClock: Clock = { now: () => new Date() };

export const uuidGenerator: IdGenerator = { next: () => randomUUID() };

/** Aleatoriedade do sistema operacional (CSPRNG), usada nas senhas provisórias. */
export const secureRandom: SecureRandom = (max) => randomInt(max);
