#!/usr/bin/env node
/* global URL, process, console */
// Procura segredos onde eles nunca podem estar: arquivos versionados, histórico do Git
// e o build do frontend (que qualquer pessoa baixa pelo navegador).
// Mostra só arquivo, linha e tipo. O valor encontrado nunca é impresso.
//
//   node scripts/check-secrets.mjs            arquivos versionados + build do front
//   node scripts/check-secrets.mjs --history  inclui todos os commits

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const withHistory = process.argv.includes('--history');

/** Arquivos que não podem estar no Git, qualquer que seja o conteúdo. */
const FORBIDDEN_PATHS = [
  { re: /(^|\/)\.env(\.(?!example$)[^/]+)?$/, why: 'arquivo .env' },
  { re: /\.(db|db-wal|db-shm|db-journal|sqlite3?)$/, why: 'banco de dados' },
  { re: /^(data|backups)\//, why: 'pasta de dados ou backup' },
  { re: /\.(pem|key|p12|pfx)$/, why: 'chave ou certificado' },
  { re: /(^|\/)id_(rsa|ed25519|ecdsa)$/, why: 'chave SSH' },
];

/** Padrões de credenciais conhecidas. */
const PATTERNS = [
  { name: 'chave privada', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'MASTER_KEY preenchida', re: /MASTER_KEY\s*=\s*["']?[A-Za-z0-9+/]{40,}={0,2}/ },
  { name: 'token do Turso/libSQL', re: /(TURSO|LIBSQL)_AUTH_TOKEN\s*=\s*["']?[\w.-]{20,}/ },
  { name: 'URL libSQL com token', re: /libsql:\/\/[^\s"'`]*authToken=[\w.-]{20,}/ },
  { name: 'JWT', re: /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/ },
  { name: 'token do GitHub', re: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|github_pat_\w{40,}/ },
  { name: 'chave da AWS', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'chave da Anthropic', re: /\bsk-ant-[\w-]{20,}/ },
  { name: 'chave da OpenAI', re: /\bsk-(proj-)?[A-Za-z0-9]{32,}\b/ },
  { name: 'chave do Stripe', re: /\b(sk|rk)_live_[A-Za-z0-9]{20,}/ },
  { name: 'token do Slack', re: /\bxox[abpors]-[A-Za-z0-9-]{10,}/ },
  { name: 'token do Vercel', re: /VERCEL_TOKEN\s*=\s*["']?[A-Za-z0-9]{20,}/ },
  { name: 'chave do Google', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  {
    name: 'senha em texto',
    re: /\b(password|passwd|senha)\s*[:=]\s*["'](?!\{\{)[^"'\s]{8,}["']/i,
    // Testes da política de senha e do login precisam de senhas inventadas.
    // Chaves e tokens continuam proibidos também nos testes.
    allowInTests: true,
  },
];

/** Arquivo de teste: pasta test/ ou nome *.test.ts / *.spec.ts. */
const isTestFile = (file) => /(^|\/)test\/|\.(test|spec)\.[cm]?[jt]sx?$/.test(file);
const patternsFor = (file) =>
  isTestFile(file) ? PATTERNS.filter((p) => !p.allowInTests) : PATTERNS;

const findings = [];
const report = (where, why) => findings.push(`${where}: ${why}`);

function scanText(label, text, patterns = PATTERNS) {
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    for (const p of patterns) if (p.re.test(line)) report(`${label}:${i + 1}`, p.name);
  });
}

const git = (...args) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });

// O próprio verificador cita os padrões; o lockfile só tem hashes de pacotes.
const SKIP = new Set(['scripts/check-secrets.mjs', 'pnpm-lock.yaml']);

// 1. Arquivos versionados e os novos ainda não commitados (fora do .gitignore)
const tracked = git('ls-files', '-z', '--cached', '--others', '--exclude-standard')
  .split('\0')
  .filter(Boolean);
for (const file of tracked) {
  for (const f of FORBIDDEN_PATHS) if (f.re.test(file)) report(file, `${f.why} versionado`);
  if (SKIP.has(file)) continue;
  const abs = join(ROOT, file);
  if (!existsSync(abs) || statSync(abs).size > 2 * 1024 * 1024) continue;
  const text = readFileSync(abs, 'utf8');
  if (!text.includes('\0')) scanText(file, text, patternsFor(file));
}

// 2. Histórico: arquivos proibidos que já entraram e linhas adicionadas com segredo
if (withHistory) {
  for (const file of new Set(git('log', '--all', '--format=', '--name-only').split('\n'))) {
    if (!file) continue;
    for (const f of FORBIDDEN_PATHS)
      if (f.re.test(file)) report(`histórico: ${file}`, `${f.why} já foi commitado`);
  }
  let commit = '';
  let file = '';
  for (const line of git('log', '--all', '-p', '--format=commit %h', '--no-color').split('\n')) {
    if (line.startsWith('commit ')) commit = line.slice(7);
    else if (line.startsWith('+++ b/')) file = line.slice(6);
    else if (line.startsWith('+') && !line.startsWith('+++') && !SKIP.has(file)) {
      for (const p of patternsFor(file))
        if (p.re.test(line)) report(`histórico ${commit} ${file}`, p.name);
    }
  }
}

// 3. Build do frontend: nada de segredo nem a MASTER_KEY real dentro do que o navegador baixa
const dist = join(ROOT, 'apps/web/dist');
if (existsSync(dist)) {
  const realKey = (() => {
    const envFile = join(ROOT, '.env');
    if (!existsSync(envFile)) return null;
    const m = readFileSync(envFile, 'utf8').match(/^MASTER_KEY=(.+)$/m);
    return m?.[1]?.trim() || null;
  })();
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
    );
  for (const abs of walk(dist)) {
    if (!/\.(js|html|css|json|map|txt)$/.test(abs)) continue;
    const text = readFileSync(abs, 'utf8');
    const label = relative(ROOT, abs);
    scanText(label, text);
    if (realKey && text.includes(realKey)) report(label, 'MASTER_KEY real dentro do build');
    if (/\bMASTER_KEY\b|DATABASE_PATH|TURSO_|process\.env/.test(text))
      report(label, 'nome de variável do servidor dentro do build');
  }
}

if (findings.length) {
  console.error(`✖ ${findings.length} possível(is) segredo(s) encontrado(s):`);
  for (const f of [...new Set(findings)]) console.error(`  - ${f}`);
  process.exit(1);
}
const scope = [
  `${tracked.length} arquivos`,
  withHistory && 'histórico completo',
  existsSync(dist) && 'build do front',
].filter(Boolean);
console.log(`✔ Nenhum segredo encontrado (${scope.join(', ')}).`);
