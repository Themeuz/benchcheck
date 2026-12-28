# Kintsugi

Double checking e padronização de formatação de máquinas para suporte de TI.

Cada cliente tem regras próprias de sistema operacional, contas, rede, VPN, softwares e periféricos. O Kintsugi guarda essas regras em **perfis de empresa**. Na bancada, você escolhe o perfil, informa o hostname e segue um checklist que se adapta às respostas. Assim nenhum passo é esquecido antes da entrega.

- **Perfis versionados.** O checklist fica dividido por categorias, com instruções detalhadas e variáveis como `{{domain}}` e `{{printerIp}}`. Cada publicação gera uma versão imutável.
- **Regras condicionais.** Itens de _decisão_ (por exemplo "Há licença Pro na BIOS?") mostram ou escondem os itens seguintes.
- **Pontos de bloqueio e itens críticos.** Um ponto de bloqueio trava os próximos passos até ser resolvido. Itens críticos impedem concluir o atendimento.
- **Execução auditável.** Você marca e desmarca itens, registra valores (serial, chave), anota observações e acompanha o progresso em tempo real. Toda ação entra numa trilha de eventos.
- **Evidências por item.** Anexe até 10 imagens JPEG, PNG ou WebP (máximo 10 MB cada) a cada item. As imagens ficam no SQLite, aparecem no relatório e cada inclusão/remoção entra na trilha de auditoria.
- **Segredos protegidos.** Senhas e chaves são cifradas no banco (AES-256-GCM), ficam mascaradas na tela e nunca entram em exportações nem relatórios.
- **Relatório de entrega.** Página pronta para imprimir ou salvar em PDF, e download em Markdown.

![Execução do checklist com decisões, itens críticos, variáveis e progresso](docs/screenshots/execucao.png)

| Atendimentos                                       | Editor de perfil                                        | Editor de item                                      |
| -------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------- |
| ![Atendimentos](docs/screenshots/atendimentos.png) | ![Editor de perfil](docs/screenshots/editor-perfil.png) | ![Editor de item](docs/screenshots/editor-item.png) |

---

## Início rápido

Pré-requisitos: **Node.js 22 ou 24 (LTS)** e **pnpm 10**.

Os comandos abaixo são digitados num terminal aberto **dentro da pasta `benchcheck`**. Funcionam igual no PowerShell (Windows), no Terminal (macOS) e no bash (Linux). Rode **um comando por vez**.

> **Windows, passo a passo**
>
> 1. Instale o Node.js **LTS** em https://nodejs.org (instalador `.msi`, opções padrão). Feche e reabra o PowerShell.
> 2. Instale o pnpm: `npm install -g pnpm@10.28.0`
> 3. Abra a pasta `benchcheck` no Explorador de Arquivos, clique na barra de endereço, digite `powershell` e tecle Enter. O PowerShell abre já dentro da pasta.
> 4. Rode os comandos abaixo, um de cada vez.
>
> No Windows PowerShell 5 (o padrão do Windows 10/11), `&&` não funciona. Por isso os comandos aparecem separados.

```bash
pnpm install
```

```bash
pnpm setup:key
```

```bash
pnpm db:seed
```

```bash
pnpm dev
```

- `pnpm setup:key` cria o `.env` com uma `MASTER_KEY` aleatória. **Guarde uma cópia dela.**
- `pnpm db:seed` é opcional e cria os perfis de exemplo "Empresa X" e "Empresa Y".
- `pnpm dev` sobe a API (http://localhost:4317) e o frontend (http://localhost:5173).

### Uso diário (processo único)

```bash
pnpm build
```

```bash
pnpm start
```

Abra http://localhost:4317. Em produção, a API serve o frontend compilado.

> ⚠️ **A `MASTER_KEY` é a única forma de decifrar os segredos.** Se ela se perder, as senhas cadastradas nos perfis precisam ser digitadas de novo. Guarde-a em um gerenciador de senhas.

### Scripts

| Comando                        | O que faz                                                      |
| ------------------------------ | -------------------------------------------------------------- |
| `pnpm dev`                     | API + Web com recarga automática                               |
| `pnpm build` / `pnpm start`    | Build do frontend e servidor único em `:4317`                  |
| `pnpm test`                    | Testes de domínio, integração (API + SQLite em memória) e web  |
| `pnpm typecheck` / `pnpm lint` | Verificação de tipos e lint (inclui regras de camadas)         |
| `pnpm setup:key`               | Gera a `MASTER_KEY` (idempotente: nunca sobrescreve)           |
| `pnpm db:seed`                 | Perfis de exemplo                                              |
| `pnpm db:backup`               | Cópia consistente do SQLite em `backups/`                      |
| `pnpm db:backup --remote`      | Backup do Turso (com as fotos) em `backups/`                   |
| `pnpm db:push-remote`          | Envia o banco local para um banco vazio no Turso               |
| `pnpm db:migrate`              | Aplica as migrations no banco configurado                      |
| `pnpm db:generate`             | Gera uma migration após alterar `schema.ts`                    |
| `pnpm user:create-admin`       | Cria o primeiro administrador (`--remote` para o Turso)        |
| `pnpm user:reset-password`     | Recupera a senha perdida de uma conta (`--remote` no Turso)    |
| `pnpm key:rotate`              | Troca a `MASTER_KEY` (`--remote` no Turso, `--finish` conclui) |
| `pnpm build:vercel`            | Monta `.vercel/output` para o deploy no Vercel                 |

---

## Arquitetura

Monorepo TypeScript (pnpm workspaces) com **Clean Architecture** no backend:

```
benchcheck/
├── packages/
│   └── contracts/            # Schemas Zod + tipos compartilhados (API ⇄ Web)
├── apps/
│   ├── api/
│   │   ├── src/
│   │   │   ├── domain/           # Regras de negócio puras (sem dependências externas)
│   │   │   │   ├── profile/      #   CompanyProfile, validação do documento
│   │   │   │   ├── execution/    #   ExecutionLog, avaliação de visibilidade/gates/progresso
│   │   │   │   ├── rules/        #   Condition (answerIs/and/or/not), templates {{var}}
│   │   │   │   └── shared/       #   DomainError
│   │   │   ├── application/      # Casos de uso + portas (interfaces)
│   │   │   ├── infrastructure/   # SQLite/Drizzle, AES-GCM, YAML, relatório Markdown, config
│   │   │   ├── presentation/     # HTTP (Fastify): rotas, mapeadores DTO, tratamento de erros
│   │   │   ├── container.ts      # Composition root (injeção de dependências manual)
│   │   │   └── main.ts
│   │   ├── drizzle/              # Migrations SQL versionadas
│   │   ├── scripts/              # setup-key, seed, backup
│   │   └── test/                 # unit/ (domínio) e integration/ (HTTP + SQLite)
│   └── web/
│       └── src/
│           ├── app/              # Router e layout
│           ├── features/
│           │   ├── profiles/     # Lista, editor, condições, variáveis
│           │   └── executions/   # Início, checklist, notas, conclusão, relatório
│           └── shared/           # Design system (ui/), cliente HTTP, utilitários
└── docs/                         # Arquitetura e ADRs
```

**Regra de dependência:** `presentation → application → domain`. A `infrastructure` implementa as portas de `application`. O ESLint bloqueia imports que violem essa regra (por exemplo, `domain` importando `drizzle-orm`).

Detalhes: [docs/architecture.md](docs/architecture.md). Decisões registradas em [docs/adr](docs/adr).

### Modelo de domínio (resumo)

| Conceito         | Descrição                                                                                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CompanyProfile` | Agregado editado como documento (rascunho). `publish()` gera `ProfileSnapshot` imutável (v1, v2…).                                                                            |
| `ChecklistItem`  | `task` (marcar), `decision` (pergunta com opções), `input` (registrar valor), `info` (lembrete). Possui `severity`, `isGate`, `visibleWhen`, anexos.                          |
| `Condition`      | `answerIs(decisão, opção)` combinável com `and` / `or` / `not`. Só pode referenciar decisões **anteriores**, o que elimina ciclos por construção.                             |
| `ExecutionLog`   | Agregado do atendimento. Guarda uma cópia congelada da versão do perfil, o estado de cada item, notas e eventos. Aplica as regras de visibilidade, bloqueio, N/A e conclusão. |

Regras de conclusão:

- Itens **críticos** ou **pontos de bloqueio** visíveis e pendentes **impedem** concluir.
- Outras pendências exigem confirmação explícita e ficam registradas como "concluído com pendências".
- "Não se aplica" exige justificativa e não vale para itens críticos nem para pontos de bloqueio.

### API

| Método         | Rota                                                                                      | Descrição                                                           |
| -------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| GET/POST       | `/api/profiles`                                                                           | Listar / criar                                                      |
| GET/PUT/DELETE | `/api/profiles/:id`                                                                       | Detalhe / salvar rascunho / excluir (bloqueado se houver histórico) |
| POST           | `/api/profiles/:id/publish` · `/duplicate` · `/archive`                                   | Publicar versão, duplicar, arquivar                                 |
| GET            | `/api/profiles/:id/export`                                                                | YAML **sem segredos**                                               |
| POST           | `/api/profiles/import`                                                                    | Importar YAML                                                       |
| GET            | `/api/profiles/:id/secrets/:key`                                                          | Revelar segredo (sob demanda)                                       |
| GET/POST       | `/api/executions`                                                                         | Listar (filtros: `status`, `profileId`, `search`) / iniciar         |
| GET            | `/api/executions/:id`                                                                     | Atendimento com visibilidade, bloqueios e progresso calculados      |
| PATCH          | `/api/executions/:id/items/:itemId`                                                       | `check` · `answer` · `input` · `notApplicable`                      |
| POST/DELETE    | `/api/executions/:id/items/:itemId/evidence` · `/api/executions/:id/evidence/:evidenceId` | Anexar / remover imagem por item                                    |
| GET            | `/api/executions/:id/evidence/:evidenceId`                                                | Abrir imagem de evidência                                           |
| POST           | `/api/executions/:id/notes` · `/complete` · `/abort`                                      | Notas e finalização                                                 |
| POST           | `/api/executions/:id/duplicate`                                                           | Novo atendimento com as respostas das decisões, outra máquina       |
| GET            | `/api/executions/:id/report.md`                                                           | Relatório em Markdown                                               |
| GET            | `/api/executions/:id/report.pdf`                                                          | Relatório em PDF, gerado no servidor                                |
| POST           | `/api/executions/:id/report/email`                                                        | Envia o PDF por e-mail (Resend), até 5 destinatários                |
| GET            | `/api/dashboard`                                                                          | Indicadores do painel (últimos 30 dias), calculados dos dados reais |
| GET            | `/api/me`                                                                                 | Usuário da sessão, nível de acesso e permissões                     |

---

## Dados, backup e Git

- O banco fica em `data/benchcheck.db` (SQLite). **Ele nunca vai para o Git**: está no `.gitignore` junto com `.env` e `backups/`.
- Para versionar os perfis, use **Exportar YAML** no menu do perfil. O arquivo é legível e seguro para um repositório privado, porque segredos saem em branco. Depois de **Importar YAML**, preencha os segredos pela interface.
- `pnpm db:backup` gera uma cópia consistente do banco, mesmo com o servidor rodando. Para restaurar, use a mesma `MASTER_KEY`.
- Em produção (Vercel + Turso), rode `pnpm db:backup --remote` de vez em quando: o plano gratuito do Turso só guarda um dia de histórico. O passo a passo do deploy está em [docs/deploy.md](docs/deploy.md).

## Segurança

- Login com contas criadas pelo administrador e permissões checadas no servidor ([ADR 0005](docs/adr/0005-controle-de-acesso.md)). Sem contas, só em localhost, o sistema abre no modo local, sem login.
- Em produção roda no Vercel com banco no Turso e fotos no Vercel Blob privado ([ADR 0006](docs/adr/0006-hospedagem-vercel.md)).
- Segredos são cifrados com AES-256-GCM (IV aleatório por valor, tag de integridade). Respostas comuns da API nunca incluem segredos.
- As instruções são renderizadas por um parser próprio, sem HTML bruto, o que evita XSS.

## Publicar no GitHub

```bash
gh repo create benchcheck --private --source . --push
```

Ou crie um repositório vazio no GitHub e rode:

```bash
git remote add origin git@github.com:<seu-usuario>/benchcheck.git
```

```bash
git push -u origin main
```

O workflow em `.github/workflows/ci.yml` roda lint, typecheck, testes e build a cada push.
