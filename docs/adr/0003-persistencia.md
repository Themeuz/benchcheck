# ADR 0003: SQLite híbrido, snapshots e YAML para versionamento

- **Status:** aceito (o driver foi trocado pelo libSQL no [ADR 0004](0004-libsql-turso.md))
- **Data:** 2026-11-19

## Contexto

Os perfis precisam de persistência confiável, backup fácil e, idealmente, versionamento em Git. O histórico de atendimentos deve refletir o checklist **como ele era** no momento da execução.

## Decisão

- **SQLite** (`better-sqlite3` + Drizzle ORM, migrations SQL versionadas em `apps/api/drizzle`). É um arquivo único, sem servidor, com backup online via `pnpm db:backup`.
- **Modelo híbrido:** tabelas relacionais para os dados consultáveis e colunas JSON para condições, opções e snapshots.
- **Versionamento de perfil:** cada publicação grava um snapshot imutável em `profile_versions`. Cada atendimento copia o snapshot da versão usada.
- **Git:** o banco nunca é versionado. Os perfis podem ser exportados como YAML legível e sem segredos, para um repositório privado ("perfis como código"), e reimportados.

## Consequências

- Editar um perfil não altera atendimentos em andamento nem o histórico.
- O snapshot duplica dados por atendimento, um custo irrelevante nesta escala (KBs).
- O YAML importado não traz segredos. Eles são preenchidos pela UI após a importação.
