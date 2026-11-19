# ADR 0001: Stack TypeScript full-stack e uso local

- **Status:** aceito
- **Data:** 2026-11-19

## Contexto

O sistema é usado por um técnico, na própria bancada, para conferir a formatação de máquinas de vários clientes. Os requisitos pedem tipagem forte, camadas bem separadas e uma UI limpa.

## Decisão

- Monorepo **TypeScript** (pnpm workspaces): API em Node + Fastify, Web em React + Vite + Tailwind.
- **Contratos compartilhados** em `packages/contracts` (Zod). O mesmo schema valida o formulário e a requisição na API.
- **Uso local e individual.** O servidor escuta apenas em `127.0.0.1` e não tem autenticação. O nome do técnico vem da configuração (`TECHNICIAN_NAME`), e o domínio já registra o técnico em cada atendimento.

## Consequências

- Uma linguagem só, com refatorações seguras de ponta a ponta.
- Para uso em rede (vários técnicos), será necessário adicionar autenticação. O domínio não muda, porque `technician` já é parte do agregado.
- Alternativa descartada: .NET + EF Core. Tem DDD idiomático, mas obriga a duplicar ou gerar tipos entre C# e TypeScript.
