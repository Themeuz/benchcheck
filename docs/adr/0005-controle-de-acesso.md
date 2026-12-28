# ADR 0005: controle de acesso por rota e modo local sem contas

- **Status:** aceito
- **Data:** 2026-12-23

## Contexto

O login (passos 1 a 4) criou contas, sessões e cargos, mas as rotas ainda aceitavam qualquer requisição vinda do localhost. Para o sistema sair do computador do técnico, cada rota precisa exigir sessão e a permissão certa, checadas no servidor. O front só esconde botões.

Ao mesmo tempo, o sistema está em uso: o servidor de desenvolvimento recarrega a cada arquivo salvo, e a tela de login só chega no passo 6. Exigir login na hora deixaria o site inutilizável até lá.

## Decisão

- **Toda rota `/api` declara o acesso** em `config.access`, com o helper `requires(...)` de `presentation/http/access.ts`:
  - `'public'`: saúde, login, logout e sessão;
  - `'authenticated'`: qualquer conta logada (`/api/me` e a troca de senha);
  - uma permissão de `domain/access/Access.ts`.
- **Rota sem declaração não sobe.** O hook `onRoute` lança erro ao registrar a rota. O teste `access.test.ts` compara a tabela completa de rotas com uma lista explícita e testa cada rota com cada cargo: 403 onde falta a permissão e nunca 401 ou 403 onde ela existe.
- **A checagem roda no `onRequest`**, antes de ler o corpo: um upload de quem não pode enviar é recusado sem ser recebido.
- **Senha provisória:** até a troca, só `/api/me` e `/api/auth/password` respondem. As demais rotas devolvem 403 com `details.reason = PASSWORD_CHANGE_REQUIRED`.
- **Modo local sem contas:** enquanto nenhuma conta existir, a requisição sem sessão entra como o técnico do `.env`, com cargo de administrador, como antes do login. Ele só vale quando todas estas condições se cumprem:
  - o servidor escuta em localhost;
  - o banco é um arquivo local, e não o Turso;
  - não há HTTPS (`SECURE_COOKIES`) nem Vercel.

  Ele acaba de vez quando a primeira conta é criada com `pnpm user:create-admin`, porque contas nunca são apagadas. No modo local não dá para criar contas nem ver a auditoria; o primeiro administrador nasce no terminal.

- **Atendimentos:**
  - o técnico passa a ser a conta logada (`created_by`), e cada evento grava quem o fez (`actor_id`);
  - a exclusão é reversível (lixeira, `executions:delete`): o atendimento some das listas e do painel, mas nada é apagado;
  - a reabertura exige motivo (`executions:reopen`).

  Exclusão, restauração e reabertura também entram na `audit_log`.

- **Senha perdida:** `pnpm user:reset-password` (com `--remote` para o Turso) redefine a senha de uma conta ativa pelo terminal, com a nova senha digitada sem eco, a política de senha de sempre, bloqueio zerado e sessões encerradas. Não existe rota HTTP para isso: com um administrador só, uma rota de recuperação seria o caminho mais fácil para tomar a conta. Quem controla o banco (e, no Turso, tem o token) já tem acesso total aos dados. A ação entra na `audit_log` com `actor_id` nulo e `via: terminal`.

## Consequências

- Rota nova exige escolher o acesso e acrescentar a linha correspondente em `access.test.ts`.
- Quem mantém o servidor no localhost continua usando o site sem login até criar o primeiro administrador. Depois disso, o login é obrigatório, e a tela de login precisa existir (passo 6).
- Fora do localhost não há modo local: sem conta, tudo responde 401.
