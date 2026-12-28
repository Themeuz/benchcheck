# Publicar no Vercel (com Turso e Vercel Blob)

Passo a passo para colocar o Kintsugi no ar. Você cria as contas e cola as chaves só nos painéis do Turso e do Vercel. Nenhuma chave vai para o Git, o chat ou o `.env` de produção.

O que fica onde:

| Parte                | Serviço               | Plano             |
| -------------------- | --------------------- | ----------------- |
| Site e API           | Vercel                | Hobby             |
| Banco                | Turso                 | Free              |
| Fotos das evidências | Vercel Blob (privado) | incluído no Hobby |

## 1. Banco no Turso

1. Entre em turso.tech com a sua conta do GitHub.
2. Crie um banco chamado `benchcheck`. Escolha a região mais perto de São Paulo que aparecer.
3. Copie o endereço do banco (começa com `libsql://`).
4. Crie um token de acesso para esse banco, com leitura e escrita. Ele aparece uma vez só: deixe a página aberta até colar no Vercel (passo 3).

## 2. Levar os dados atuais (opcional)

Se quiser começar com os perfis e atendimentos que já estão no seu computador:

```bash
cd ~/benchcheck
export PATH=~/.npm-global/bin:$PATH
pnpm db:backup          # por segurança, antes de tudo
pnpm db:push-remote     # pergunta o endereço e o token do Turso
```

O token não aparece na tela. O comando recusa se o banco do Turso já tiver dados, e pede para você digitar `ENVIAR` antes de copiar.

## 3. Projeto no Vercel

1. Entre em vercel.com com a sua conta do GitHub e importe o repositório `Themeuz/benchcheck`.
2. Deixe o framework como **Other** e os comandos em branco: o `vercel.json` do repositório já diz como instalar e montar.
3. **Antes do primeiro deploy**, em _Environment Variables_, crie estas variáveis só para o ambiente **Production**. Marque as chaves como _Sensitive_.

   | Variável                | Valor                                                                 |
   | ----------------------- | --------------------------------------------------------------------- |
   | `MASTER_KEY`            | **a mesma do seu `.env`**; sem ela, os segredos já gravados não abrem |
   | `DATABASE_URL`          | endereço `libsql://...` do passo 1                                    |
   | `TURSO_AUTH_TOKEN`      | token do passo 1                                                      |
   | `ALLOWED_EMAIL_DOMAINS` | domínios da empresa, separados por vírgula                            |
   | `TECHNICIAN_NAME`       | opcional                                                              |

   Para copiar a `MASTER_KEY`, abra o `.env` no seu computador e copie o valor direto para o Vercel.

4. Em _Storage_, crie um **Blob** com acesso **Private** e conecte ao projeto (ambiente Production). Marque a opção que adiciona o token de leitura e escrita: ela cria a variável `BLOB_READ_WRITE_TOKEN`.
5. Em _Settings → Functions_, escolha a região mais perto do banco do Turso (São Paulo é `gru1`). Depois do deploy, confira no cabeçalho `x-vercel-id` de uma resposta da API: o trecho depois de `::` mostra onde a função rodou.
6. Faça o deploy. O build monta o site e, em produção, aplica as migrations no Turso.

Se o build falhar com "Configuração incompleta no Vercel", a mensagem diz o nome da variável que falta. Crie a variável e clique em _Redeploy_.

## 4. Primeiro administrador

Pule este passo se você levou os dados no passo 2 e já tinha um administrador.

```bash
pnpm user:create-admin --remote
```

O comando usa o `ALLOWED_EMAIL_DOMAINS` do seu `.env` local e pergunta o endereço e o token do Turso. A senha que você escolher é digitada sem aparecer na tela.

## 5. Conferir

1. Abra `https://<seu-projeto>.vercel.app/api/health`. Deve aparecer `{"status":"ok"}`.
2. Abra o site, entre com o administrador e crie as contas dos técnicos em **Usuários**.
3. Abra um atendimento de teste, anexe uma foto, veja se ela abre e mande o atendimento para a lixeira.

## Esqueci a senha (inclusive a do administrador)

Não há botão de "esqueci a senha" no site, de propósito: quem recupera é quem controla o banco, pelo terminal. Para uma conta que não é a única administradora, a pessoa também pode pedir ao administrador uma senha provisória na aba **Usuários**.

```bash
cd ~/benchcheck
pnpm user:reset-password --remote
```

O comando pergunta o endereço e o token do Turso, o e-mail da conta e a **nova senha** (duas vezes, sem aparecer na tela). Com `--remote` ele mexe no banco de produção; sem `--remote`, no banco local do seu computador.

A senha antiga deixa de valer, o bloqueio por tentativas erradas é desfeito e todas as sessões abertas dessa conta caem. A nova senha segue a mesma regra das outras (12 a 128 caracteres, maiúscula, minúscula, número e símbolo, sem o nome ou o e-mail). Fica um registro na auditoria, feito pelo terminal.

## Envio do relatório por e-mail (Resend)

O relatório em PDF é baixado sem configurar nada. Já o envio por e-mail precisa de uma conta no [Resend](https://resend.com), que é gratuito até 100 e-mails por dia e 3.000 por mês. Sem essa configuração, o botão "Enviar por e-mail" não aparece.

1. **Conta:** crie a conta no Resend.
2. **Domínio:** em **Domains → Add Domain**, informe `hinfoluz.com.br`. O Resend mostra 3 registros DNS (MX, TXT/SPF e TXT/DKIM). Quem cuida do DNS do domínio adiciona esses registros. Quando os três ficarem **Verified**, o domínio está pronto.
3. **Chave:** em **API Keys → Create API Key**, escolha a permissão **Sending access**, restrita ao domínio. Copie a chave (começa com `re_`) direto para o Vercel. Não cole no chat nem no `.env` de produção.
4. **Vercel:** em Settings → Environment Variables (ambiente Production), crie:
   - `RESEND_API_KEY`: a chave do passo 3;
   - `REPORT_EMAIL_FROM`: o remetente, por exemplo `Kintsugi <relatorios@hinfoluz.com.br>`. O endereço não precisa existir como caixa de entrada, mas precisa ser do domínio verificado.

   Depois faça um novo deploy.

5. **Conferir:** abra um atendimento concluído, clique em "Ver relatório" e depois em "Enviar por e-mail". Mande primeiro para você.

**Como funciona**

- Só atendimento concluído ou cancelado pode ser enviado. O PDF pode ser baixado a qualquer momento.
- Até 5 destinatários por envio, de qualquer domínio, com uma mensagem opcional. As respostas vão para o e-mail de quem enviou.
- Cada envio fica na auditoria: quem enviou, para quem e quando, sem o conteúdo.
- O limite é de 5 envios por minuto. PDF acima de 15 MB (muitas fotos) não vai por e-mail: baixe e envie por outro meio.
- Se o Resend recusar (por exemplo, domínio ainda não verificado), o motivo aparece na tela.

## Trocar a MASTER_KEY

Troque a chave se ela vazou, apareceu num lugar onde não devia ou por rotina. A chave cifra os segredos dos perfis (senhas e licenças) em três lugares do banco: as variáveis dos perfis, as versões publicadas e a cópia congelada em cada atendimento. As fotos e as senhas de login não usam a chave.

A chave do Vercel e a do Turso não mudam no mesmo instante. Por isso a troca usa duas chaves ao mesmo tempo: a nova, que cifra tudo, e a antiga (`MASTER_KEY_PREVIOUS`), que só decifra. O site funciona em todos os passos, e cada comando pode ser repetido.

1. **Backup de produção**, com a chave antiga: `pnpm db:backup --remote`.
2. **Gerar a chave nova:** `pnpm key:rotate`. Pede para você digitar `TROCAR`, faz um backup local, grava a chave nova no `.env` (a atual vira `MASTER_KEY_PREVIOUS`) e recifra o banco local. Nenhuma chave aparece na tela.
3. **Vercel:** em Settings → Environment Variables, troque o valor de `MASTER_KEY` e crie `MASTER_KEY_PREVIOUS` (ambiente Production), copiando os dois do `.env`. Depois faça um novo deploy (Deployments → Redeploy).
4. **Recifrar a produção:** `pnpm key:rotate --remote`. Pergunta o endereço e o token do Turso, sem eco. A recifragem é uma transação única: antes de confirmar, o comando confere que todo segredo abre com a chave nova e que o texto não mudou. Se algo falhar, nada é gravado.
5. **Conferir o site:** entre e abra um perfil com segredo.
6. **Terminar:** `pnpm key:rotate --finish`. Pede `SIM`, confere o banco local só com a chave nova e tira `MASTER_KEY_PREVIOUS` do `.env`. Apague também `MASTER_KEY_PREVIOUS` no Vercel e faça um novo deploy.

**Cuidados**

- Backups feitos antes da troca só abrem com a chave antiga. Guarde-a no cofre de senhas enquanto esses backups existirem.
- Se um passo falhar, rode o mesmo comando de novo depois de corrigir a causa.
- Para desistir antes do passo 6, volte `MASTER_KEY` ao valor antigo no `.env` e no Vercel, e apague `MASTER_KEY_PREVIOUS`, só se o banco ainda não tiver sido recifrado. Depois de recifrar, o caminho é terminar a troca.

## Dia a dia

- Cada push na `main` publica sozinho. As migrations rodam no build.
- Backup, de preferência toda semana (o Turso gratuito só guarda um dia de histórico):

  ```bash
  pnpm db:backup --remote
  ```

  Ele pergunta o endereço e o token do Turso e, se você colar também o token do Blob, traz as fotos junto. O arquivo vai para `backups/`, que não vai para o Git.

- Guarde a `MASTER_KEY` num cofre de senhas. Sem ela, o backup abre, mas os segredos não.

## Limites e cuidados

- **Plano Hobby:** os termos do Vercel restringem o plano a uso não comercial. Se o projeto for suspenso, passe para o Pro; o código não muda.
- **Fotos:** até 4 MB por foto. O navegador reduz as maiores antes de enviar.
- **Limite por IP:** com várias instâncias, ele fica mais fraco. O bloqueio de login depois de 5 erros continua valendo, porque fica no banco.
- **Prévias:** como as variáveis ficam só em Production, os deploys de prévia (outras branches) não acessam o banco e respondem com erro. Isso é de propósito.

## Problemas comuns

| Sintoma                                             | Causa provável                                                         |
| --------------------------------------------------- | ---------------------------------------------------------------------- |
| Build falha com "Configuração incompleta"           | falta uma variável; o nome está na mensagem                            |
| "Endereço não autorizado" (403) num domínio próprio | inclua o domínio em `ALLOWED_HOSTS`                                    |
| Os segredos dos perfis não abrem                    | a `MASTER_KEY` do Vercel é diferente da do `.env`                      |
| Erro interno (500)                                  | veja os logs do projeto no Vercel; o motivo fica lá, nunca na resposta |
