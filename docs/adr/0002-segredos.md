# ADR 0002: Segredos cifrados no banco

- **Status:** aceito
- **Data:** 2026-11-19

## Contexto

Os checklists contêm credenciais de clientes, como a senha do admin local e o usuário de domínio. Elas não podem vazar via Git, backup, exportação ou relatório.

## Decisão

- Variáveis de perfil marcadas como `isSecret` são cifradas com **AES-256-GCM**. Cada valor usa um IV aleatório de 12 bytes e é gravado no envelope `enc:v1:<iv>:<tag>:<dados>`.
- A chave mestra (`MASTER_KEY`, 32 bytes em base64) fica no `.env`, que é ignorado pelo Git. `pnpm setup:key` a gera e nunca sobrescreve uma chave existente.
- A cifragem acontece na infraestrutura (`SnapshotCodec`), inclusive nos snapshots de versão e de atendimento.
- A API nunca devolve segredos em respostas comuns (`value: null`, `hasValue: true`). Há endpoints explícitos de revelação, usados pelo botão de olho e pelo de copiar.
- A exportação YAML e os relatórios **mascaram** segredos.

## Consequências

- Perder a `MASTER_KEY` torna os segredos irrecuperáveis. O README alerta para guardar uma cópia.
- Trocar a chave exige um script de recifragem, que fica para o futuro, se necessário.
