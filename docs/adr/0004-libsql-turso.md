# ADR 0004: libSQL no lugar do better-sqlite3, pronto para o Turso

- **Status:** aceito
- **Data:** 2026-12-23
- **Substitui:** o driver citado no [ADR 0003](0003-persistencia.md). O modelo de dados, os snapshots e o YAML continuam iguais.

## Contexto

O BenchCheck vai sair do localhost para o Vercel, que não tem disco permanente. O banco precisa ficar num serviço gerenciado, e o escolhido foi o Turso, que é SQLite servido pela rede. O `better-sqlite3` só abre arquivo local e é síncrono.

## Decisão

- **Driver `@libsql/client` com `drizzle-orm/libsql`.** O mesmo código abre `data/benchcheck.db` no computador e `libsql://...` no Turso; só muda a configuração (`DATABASE_URL` e `TURSO_AUTH_TOKEN`). Sem `DATABASE_URL`, vale o arquivo de `DATABASE_PATH`.
- **Schema e migrations sem mudança.** O arquivo atual abre sem reaplicar migrations; conferido numa cópia do banco real (mesmas contagens, `integrity_check` ok, nenhuma violação de chave estrangeira).
- **Fila de gravação (`WriteQueue`).** O libSQL usa um pool de conexões e, no arquivo local, cada conexão abre com `busy_timeout` zerado. Duas transações de escrita simultâneas no mesmo processo travavam: a espera do SQLite bloqueia a thread do Node e a primeira transação nunca chega ao commit. As gravações passam por uma fila (uma por vez, como no driver anterior) e as leituras seguem livres no pool, já que no modo WAL leitura não espera escrita. Um teste de integração dispara 45 gravações e 15 leituras simultâneas num arquivo real; sem a fila ele falha por impasse.
- **Chaves estrangeiras.** O libSQL liga `foreign_keys` em toda conexão; a abertura confere e liga se precisar.
- **Backup local com `VACUUM INTO`**, que gera uma cópia consistente com o servidor ligado. No Turso, valem os backups do serviço.

## Consequências

- Os repositórios ficaram assíncronos por dentro. Os ports já eram assíncronos, então domínio, casos de uso e rotas não mudaram.
- Em produção sem servidor fixo, cada instância tem sua própria fila. A concorrência entre instâncias fica com o Turso.
- O `better-sqlite3` saiu das dependências. O pnpm ainda o lista como par opcional do `drizzle-orm`, mas ninguém o importa (o ESLint bloqueia) e a parte nativa não é compilada.
