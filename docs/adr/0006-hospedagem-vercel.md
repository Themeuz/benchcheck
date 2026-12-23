# ADR 0006: Hospedagem no Vercel com Turso e Vercel Blob

- **Status:** aceito
- **Data:** 2026-12-23
- **Relacionados:** [ADR 0004](0004-libsql-turso.md) (driver libSQL) e [ADR 0005](0005-controle-de-acesso.md) (login e permissões).

## Contexto

O BenchCheck sai do localhost para ser usado por menos de 10 técnicos. O Vercel não tem disco permanente, aceita no máximo 4,5 MB por requisição e cria instâncias da função sob demanda. Foram comparados Vercel Pro, Vercel Hobby, Cloudflare Workers, Azure App Service F1 e GitHub Pages.

O dono do projeto escolheu o **Vercel Hobby**, ciente de que os termos do plano restringem o uso a fins não comerciais. A justificativa é que o sistema ainda é um projeto. Se o Vercel suspender a conta, o plano é passar para o Pro, sem mudar o código.

## Decisão

- **Banco no Turso** pelo cliente HTTP do libSQL (`@libsql/client/web`), sem binário nativo na função.
- **Fotos no Vercel Blob com acesso privado.** A porta `EvidenceFileStore` tem uma implementação para o Blob. Sem token, as fotos continuam no banco, como no uso local. A tabela `execution_evidence` ganhou `storage_key`, e `data` passou a aceitar nulo. As fotos antigas, gravadas no banco, continuam abrindo. A foto vai para o Blob antes da transação; se o banco falhar, ela é apagada. Ao remover uma evidência, o arquivo só é apagado depois do commit. A API entrega a foto depois de conferir o acesso; não existe link público.
- **Limite de 4 MB por foto.** O navegador reduz a foto (JPEG, até 2560 px) antes de enviar quando ela passa do limite.
- **Build Output API** em vez da detecção automática do Vercel. O `pnpm build:vercel` monta `.vercel/output`:
  - `static/`, com o site, servido pela CDN;
  - `functions/api/server.func`, com a API num único arquivo gerado pelo esbuild;
  - `config.json`, com as rotas e os mesmos cabeçalhos de segurança da API (`SECURITY_HEADERS`).

  O formato é documentado e não depende de adivinhar a estrutura do monorepo.

- **Uma função para toda a API.** O `nodeHandler` lê o corpo cru (sem os helpers do Vercel) e repassa ao Fastify com `inject`. Status, cabeçalhos (inclusive vários `Set-Cookie`) e bytes voltam intactos. Se o sistema não montar, por exemplo por falta de configuração, a resposta é um 500 sem detalhes e o motivo fica só no log.
- **Migrations no build de produção** (`VERCEL_ENV=production`), uma vez por deploy, e não a cada instância nova. Os deploys de prévia não mexem no banco.
- **Configuração conferida ao subir.** Com `VERCEL=1`, faltar `MASTER_KEY`, `DATABASE_URL`, `TURSO_AUTH_TOKEN`, `BLOB_READ_WRITE_TOKEN` ou `ALLOWED_EMAIL_DOMAINS` impede a subida; a mensagem cita só os nomes. Um banco em arquivo é recusado, porque sumiria a cada instância. Os endereços que o Vercel informa (`VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_URL`, `VERCEL_BRANCH_URL`) entram nos hosts aceitos. `TRUST_PROXY` e os cookies seguros ligam sozinhos.
- **Comandos para o Turso sem guardar o token.** `pnpm db:push-remote`, `pnpm db:backup --remote` e `pnpm user:create-admin --remote` perguntam o endereço e o token na hora, sem eco. Assim o `.env` local continua apontando para o banco local. A cópia entre bancos (`copyDatabase`) recusa um destino com dados, segue a ordem das chaves estrangeiras e mantém os segredos cifrados. No backup, ela traz as fotos do Blob para dentro do arquivo.

## Consequências

- **O limite de requisições por IP fica na memória de cada instância.** Com várias instâncias, ele fica mais fraco. O bloqueio por conta (5 erros, 15 minutos) não muda, porque fica no banco.
- Cada consulta ao Turso é uma ida pela rede. A função e o banco devem ficar na mesma região, ou o mais perto possível.
- A primeira requisição depois de um tempo parado é mais lenta (instância nova).
- O plano gratuito do Turso guarda só um dia de histórico. Por isso, `pnpm db:backup --remote` deve rodar de vez em quando.
- O `VercelBlobEvidenceStore` foi testado com o SDK simulado. A função empacotada foi testada de ponta a ponta contra um servidor local que fala o protocolo HTTP do libSQL. A integração real com o Blob e o Turso só se confirma no primeiro deploy (ver `docs/deploy.md`).
