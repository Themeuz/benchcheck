# Arquitetura

## Visão geral

```
┌──────────────────────── apps/web (React + Vite) ────────────────────────┐
│ features/profiles   features/executions   shared/ui (design system)     │
│          │ TanStack Query (cache + UI otimista)                          │
└──────────┼───────────────────────────────────────────────────────────────┘
           │ HTTP JSON  (tipos e validação: packages/contracts — Zod)
┌──────────▼──────────────────── apps/api ────────────────────────────────┐
│ presentation/http   rotas Fastify → valida com contracts → caso de uso   │
│        │            mappers: domínio → DTO (segredos removidos)           │
│ application         casos de uso + portas (ProfileRepository, Clock…)     │
│        │                                                                  │
│ domain              CompanyProfile · ExecutionLog · Condition · Template  │
│        ▲                                                                  │
│ infrastructure      Drizzle/SQLite · AesGcmSecretCipher · YAML · Markdown │
└───────────────────────────────────────────────────────────────────────────┘
```

O `container.ts` é o _composition root_: instancia as implementações concretas e as injeta nos casos de uso. Não há framework de DI. A injeção manual é explícita e suficiente nessa escala.

## Por que o domínio é o centro

As regras que eliminam erro humano ficam todas no domínio e são cobertas por testes unitários sem banco nem HTTP:

- **Visibilidade condicional** (`evaluateChecklist`). Percorre os itens em ordem e mantém um mapa de respostas _apenas das decisões visíveis_. Uma decisão escondida não propaga a resposta, então cadeias como "licença = Não → caminho = Home → instalar Home" se desfazem corretamente quando a primeira resposta muda.
- **Pontos de bloqueio.** Um item `isGate` pendente marca como `locked` os itens seguintes da mesma categoria. O agregado rejeita alterações em itens bloqueados ou invisíveis.
- **Conclusão.** Críticos e pontos de bloqueio pendentes impedem concluir. Demais pendências exigem `acknowledgePending`.
- **Validação do perfil.** Ids únicos, decisões com 2 ou mais opções, condições que só referenciam decisões anteriores (sem ciclos) e variáveis `{{x}}` existentes.

## Persistência

SQLite com modelo híbrido:

- **Relacional** para o que se consulta e filtra: perfis, categorias, itens, estados de item, notas, eventos e um resumo de execuções (hostname, status, percentual).
- **JSON** para estruturas polimórficas e imutáveis: `visible_when_json`, `options_json` e os snapshots de versão (`profile_versions.snapshot_json`, `executions.snapshot_json`).

O perfil é salvo como documento: os filhos são substituídos atomicamente numa transação. Chaves compostas (`profile_id`, `id`) permitem importar ou duplicar perfis mantendo os ids internos que as condições referenciam.

Os segredos são cifrados no adaptador (`SnapshotCodec` + `AesGcmSecretCipher`), nunca no domínio. O domínio trabalha com texto puro em memória, e a cifragem é um detalhe de infraestrutura.

## Frontend

- Organizado por _features_. Aplicar as quatro camadas formais no React seria cerimônia sem ganho.
- Tipos vêm de `@benchcheck/contracts`, a mesma fonte usada pela API para validar.
- A marcação de itens usa atualização otimista. A resposta do servidor, com visibilidade, bloqueios e progresso recalculados, substitui o cache em seguida. Assim o domínio continua sendo a única fonte da verdade.
- As instruções passam por um parser mínimo (negrito, código, listas, links, `{{variáveis}}`), sem `dangerouslySetInnerHTML`.
