# Kintsugi (antigo BenchCheck): contexto para o Claude Code

Sistema web de **double checking e padronização de formatação de máquinas** para suporte de TI. Cada cliente (empresa) tem um **perfil** com um checklist próprio: sistema operacional, contas, rede/VPN, softwares e periféricos. Na bancada, o técnico escolhe o perfil, informa o hostname ou patrimônio e executa o checklist, com regras condicionais, progresso em tempo real e notas.

Uso **local e individual** (localhost, sem login). UI em pt-BR, estilo Apple HIG (temas claro e escuro).

## Comandos

```bash
pnpm install          # dependências
pnpm setup:key        # cria .env com MASTER_KEY (idempotente, nunca sobrescreve)
pnpm db:seed          # perfis de exemplo (Empresa X / Empresa Y)
pnpm dev              # API :4317 + Web :5173 (proxy /api)
pnpm build; pnpm start  # produção: API serve o frontend em :4317
pnpm test             # Vitest: domínio (unit) + API (integração com SQLite em memória) + web
pnpm typecheck; pnpm lint; pnpm format:check
pnpm check:secrets    # procura segredos nos arquivos, no histórico do Git e no build do front
pnpm db:generate      # gerar migration após alterar apps/api/src/infrastructure/persistence/schema.ts
pnpm user:create-admin  # cria o primeiro administrador; pede a senha no terminal, sem eco (exige ALLOWED_EMAIL_DOMAINS)
pnpm build:vercel     # monta .vercel/output (Build Output API); no deploy de produção aplica as migrations
pnpm db:migrate       # aplica as migrations no banco configurado
pnpm db:push-remote   # copia o banco local para um banco vazio no Turso (endereço e token perguntados, sem eco)
pnpm db:backup --remote; pnpm user:create-admin --remote  # o mesmo contra o Turso
pnpm key:rotate [--remote|--finish]  # troca a MASTER_KEY em 3 passos sem deixar o sistema ilegível (docs/deploy.md); nenhuma chave aparece na tela
pnpm user:reset-password [--remote]  # recupera a senha perdida (inclusive a do administrador); nova senha digitada sem eco, sessões encerradas, auditado
```

Deploy no Vercel Hobby + Turso + Vercel Blob privado: passo a passo em `docs/deploy.md`, decisões no `docs/adr/0006-hospedagem-vercel.md`. Credenciais de produção só nas variáveis do Vercel; o `.env` local continua apontando para o banco local.

Antes de dizer que algo está pronto, rode `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm check:secrets`.

## Stack

Monorepo pnpm, TypeScript strict.

- `packages/contracts`: schemas Zod e tipos compartilhados entre API e Web (fonte única de validação).
- `apps/api`: Node 22+, Fastify 5, Drizzle ORM + libSQL (`@libsql/client`: arquivo local ou Turso), YAML, Vitest.
- `apps/web`: React 19, Vite 7, Tailwind 4, TanStack Query 5, React Router 7.

## Arquitetura (obrigatória)

`apps/api/src`:

- `domain/`: regras puras. **Sem imports externos** (nem zod, drizzle, node:*). O ESLint bloqueia.
- `application/`: casos de uso e `ports.ts` (interfaces). Não conhece frameworks nem infraestrutura.
- `infrastructure/`: libSQL/Drizzle, AES-GCM, YAML, relatório Markdown, config, fotos no Vercel Blob (`storage/`) e saída do build do Vercel (`deploy/`). Toda gravação passa pela `WriteQueue` (ver `docs/adr/0004-libsql-turso.md`).
- `server.ts` monta o sistema a partir da configuração; `main.ts` sobe o servidor local e `vercel.ts` é a função do Vercel (via `presentation/http/nodeHandler.ts`).
- `presentation/http/`: rotas Fastify. Valida com os schemas de `@benchcheck/contracts`, chama o caso de uso e mapeia domínio para DTO em `mappers.ts`.
- `container.ts`: composition root (injeção de dependências manual).

`apps/web/src`: organizado por feature (`features/profiles`, `features/executions`). O design system fica em `shared/ui` e os tokens em `shared/styles/index.css`.

## Regras de domínio (não quebrar)

- `CompanyProfile` é editado como documento (rascunho). `publish()` gera um snapshot imutável (v1, v2…).
- Um atendimento (`ExecutionLog`) copia o snapshot da versão. Editar o perfil nunca altera o histórico.
- Tipos de item: `task`, `decision`, `input` (com regex opcional) e `info` (não conta no progresso).
- `visibleWhen` (`answerIs` / `and` / `or` / `not`) só pode referenciar decisões **anteriores**, o que impede ciclos. Uma decisão oculta não propaga a resposta.
- Ponto de bloqueio (`isGate`) pendente trava os itens seguintes da mesma categoria.
- Concluir: item `critical` ou ponto de bloqueio pendente **bloqueia**. Outras pendências exigem `acknowledgePending`.
- "Não se aplica" exige justificativa e não vale para itens críticos nem para pontos de bloqueio.
- Toda ação gera um `ExecutionEvent` (trilha de auditoria append-only).
- Cargos fixos em `domain/access/Access.ts`: Técnico Jr (padrão de toda conta), Técnico Pleno e Administrador. Permissão é checada no servidor com `assertCan` (403 `FORBIDDEN`); o front só esconde botões.
- Toda rota `/api` declara o acesso com `requires('public' | 'authenticated' | permissão)` (`presentation/http/access.ts`); rota sem declaração impede o servidor de subir, e `access.test.ts` confere a tabela inteira e cada cargo. Sem contas e só em localhost, vale o modo local (técnico do `.env` como administrador); ver `docs/adr/0005-controle-de-acesso.md`.
- Relatório em PDF (`GET /api/executions/:id/report.pdf`, `PdfReportRenderer` com `pdf-lib`, sem navegador) e envio por e-mail (`POST /api/executions/:id/report/email`, `EmailExecutionReport`, Resend): só atendimento concluído ou cancelado e fora da lixeira, até 5 destinatários de qualquer domínio, mensagem até 1000 caracteres, PDF até 15 MB, 5 envios por minuto por IP, resposta vai para quem enviou, auditoria `execution.report_emailed` com os destinatários e sem o conteúdo. Sem `RESEND_API_KEY` e `REPORT_EMAIL_FROM`, o envio fica desligado e o botão some (`features.reportEmail` no `/api/me`). Regras em `domain/report/ReportEmail.ts`.
- Duplicar atendimento (`DuplicateExecution`, `POST /api/executions/:id/duplicate`): cria um atendimento novo na versão mais recente publicada do perfil e copia só as respostas das decisões que ainda valem (`copyDecisionsFrom`); itens marcados, valores, notas, fotos, hostname, patrimônio e série não são copiados; o primeiro evento registra "duplicado de HOSTNAME". Atendimento na lixeira precisa ser restaurado antes; perfil arquivado bloqueia.
- Atendimento guarda o autor (`created_by`) e quem fez cada evento (`actor_id`). Exclusão é reversível (lixeira) e reabrir exige motivo.
- Contas (`UserAccount`) são criadas pelo administrador, sem autocadastro, com e-mail dos domínios permitidos (só o domínio exato) e senha provisória (`generateTemporaryPassword`, 16 caracteres) que precisa ser trocada no primeiro login. Contas nunca são apagadas, só desativadas.
- Senha perdida: só pelo terminal de quem controla o banco (`pnpm user:reset-password`, `domain` `recoverPassword`); não existe rota HTTP para isso, de propósito. Zera o bloqueio, encerra as sessões e grava `user.password_reset` com `actor_id` nulo e `via: terminal`.
- Sempre há pelo menos um administrador ativo; ninguém desativa a própria conta. Trocar cargo, senha ou desativar encerra as sessões (`sessionsValidAfter`).
- Senha (`validatePassword`): 12 a 128 caracteres, maiúscula, minúscula, número e especial; sem o próprio e-mail ou nome e fora da lista de palavras fracas, inclusive com troca de letra por símbolo. 5 erros seguidos bloqueiam o login por 15 minutos.

## Segurança

- Variáveis `isSecret` são cifradas com AES-256-GCM pela `MASTER_KEY` do `.env`, em 3 lugares (variáveis, versões publicadas e atendimentos). Na troca da chave, `MASTER_KEY_PREVIOUS` só decifra e `rotateSecrets` recifra tudo numa transação conferida antes de confirmar. Respostas comuns da API trazem `value: null`; a revelação é feita por endpoint explícito.
- Segredos nunca entram em YAML exportado, relatórios ou logs.
- Nunca commitar `.env`, `data/`, `backups/` nem `*.db`.
- As instruções são renderizadas pelo parser próprio `shared/lib/richText.ts`, sem `dangerouslySetInnerHTML` (o ESLint bloqueia).
- `presentation/http/security.ts`: aceita só os `Host` de `ALLOWED_HOSTS` (mais localhost), recusa escrita com `Origin` de outro site, manda CSP e outros cabeçalhos em toda resposta, `no-store` na API e limite de requisições por IP (rotas de segredo, importação e upload têm limite menor). Sem CORS de propósito.
- SQL só pelo Drizzle; o ESLint bloqueia `sql.raw` e o driver cru. Parâmetros de URL usam `routeId`; corpos de comando são `strictObject`.
- O frontend não guarda token nem chave. O script de tema fica em `public/theme-init.js` para a CSP não liberar scripts inline.

## Convenções

- Textos de UI e mensagens de erro em pt-BR, frases curtas, sentence case.
- Commits em português, com escopo (`feat(api):`, `fix(web):`, `docs:`).
- Toda regra de negócio nova entra no domínio com teste unitário. Toda rota nova ganha teste de integração em `apps/api/test/integration` e uma linha na tabela de `access.test.ts`.

## Status (dez/2026)

v0.1 funcional: CRUD de perfis, editor de checklist com condições, variáveis e segredos, publicação e versões, importação e exportação YAML, execução com gates e N/A, notas, conclusão, relatório para impressão ou PDF e download em Markdown, backup e seed. Painel com indicadores reais (`/api/dashboard`), barra lateral, tema claro/escuro/automático (tokens em `shared/styles/index.css`) e níveis de acesso preparados para login (`domain/access`, `/api/me`). Consulta de comandos PowerShell e CMD na barra lateral (`features/commands/catalog.ts`; o site só mostra e copia, nunca executa; "Script NNN" nos comentários indica o .ps1 de origem). 306 testes passando. Login em andamento: passo 1 (domínio de cargos, senha e contas), passo 2 (driver libSQL, pronto para o Turso) e passo 3 (tabelas `users`, `sessions` e `audit_log`, esta só de inserção por gatilho; autor e exclusão reversível nos atendimentos; senha com scrypt; `pnpm user:create-admin`) e passo 4 (rotas `/api/auth/login`, `logout`, `session` e `password`: cookie `HttpOnly` e `SameSite=Strict` com só o hash do token no banco, sessão de 12 h que cai após 2 h sem uso, mesma resposta e mesmo tempo para e-mail inexistente ou senha errada, troca de senha que encerra as outras sessões) prontos. Passo 5 pronto: permissão em todas as rotas, gestão de contas (`/api/users`), auditoria (`/api/audit`), lixeira e reabertura de atendimentos. Passo 6 pronto: telas `/login` e `/account/password` (troca obrigatória com senha provisória), aba Usuários, filtro Lixeira, Reabrir e Restaurar no atendimento, guarda de sessão (`app/SessionGuard.tsx`, `features/session/api.ts`) e botões e links escondidos por cargo com `useCan`; no modo local a barra lateral avisa que não há login. Passo 7 pronto no código: deploy no Vercel Hobby (Build Output API, uma função para a API, site na CDN), banco no Turso, fotos no Vercel Blob privado (até 4 MB, reduzidas no navegador; as antigas continuam no banco), migrations no build de produção, configuração conferida ao subir e comandos `--remote` para enviar o banco, criar o administrador e fazer backup. Em produção desde 23/12/2026 (Vercel Hobby, Turso e Vercel Blob privado), com o administrador criado por `pnpm user:create-admin --remote` e o login conferido; o endereço fica nas configurações do projeto no Vercel, não no repositório. Página 404 própria, CTAs e links internos entre perfil e atendimentos (`?profileId=`). O visual anterior está na tag Git `layout-original`. CI em `.github/workflows/ci.yml`.

## Próximos passos sugeridos

1. Validar no Windows (`pnpm install` / `pnpm dev`) e corrigir o que aparecer.
2. Evidências por item (upload de fotos e prints): prontas no atendimento e no relatório (fotos em grade com legenda "Foto N de M", impressão liberada só depois de carregarem, `features/executions/reportPhotos.ts`). O Markdown baixado traz só o link da foto, de propósito.
3. Rotação da `MASTER_KEY`: pronta (`pnpm key:rotate`).
4. Reabrir atendimento concluído: pronto, com evento de auditoria. Duplicar atendimento: pronto.
5. Relatório PDF gerado no servidor e envio por e-mail: pronto (`pdf-lib`, Resend; ver `docs/deploy.md`).
6. Modo multiusuário (login por técnico), se o uso sair do localhost.
