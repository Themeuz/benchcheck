/**
 * Cria o arquivo `.env` na raiz com uma MASTER_KEY aleatória (idempotente:
 * nunca sobrescreve uma chave existente, pois isso tornaria os segredos ilegíveis).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ENV_FILE, REPO_ROOT } from '../src/infrastructure/config/config';
import { AesGcmSecretCipher } from '../src/infrastructure/crypto/AesGcmSecretCipher';

const example = resolve(REPO_ROOT, '.env.example');
const current = existsSync(ENV_FILE)
  ? readFileSync(ENV_FILE, 'utf8')
  : readFileSync(example, 'utf8');

const keyLine = current.split('\n').find((l) => l.startsWith('MASTER_KEY='));
if (keyLine && keyLine.slice('MASTER_KEY='.length).trim()) {
  console.log('✔ MASTER_KEY já configurada em .env — nada a fazer.');
  process.exit(0);
}

const key = AesGcmSecretCipher.generateKey();
const next = keyLine
  ? current.replace(keyLine, `MASTER_KEY=${key}`)
  : `${current.trimEnd()}\nMASTER_KEY=${key}\n`;
writeFileSync(ENV_FILE, next, { mode: 0o600 });

console.log('✔ .env criado com uma nova MASTER_KEY.');
console.log('⚠  Guarde uma cópia desta chave em local seguro (ex.: gerenciador de senhas).');
console.log('   Sem ela, os segredos cifrados no banco não podem ser recuperados.');
