# Planejamento 2027 (PMO) · Paraty by UTMB

Sistema de planejamento do ano da UTMB Brasil: painel do ano, linha do tempo (Gantt), quadro, lista, projetos,
minha semana, templates, inbox de reuniões, áreas e pessoas, e lembretes no Slack.

As decisões de produto estão em [DECISOES.md](DECISOES.md).

## Como está montado

- **Banco**: o mesmo Supabase do sistema comercial, no schema `pmo` (migrations em `supabase/migrations`).
  O PMO lê do comercial `profiles`, `companies`, `editions`, `events` e `meetings`, e só escreve em `public.tasks`
  (sugestão de reunião aprovada como tarefa do comercial) e em `public.allowed_emails` (login liberado).
- **Acesso**: login Google pelo Supabase Auth. Entra quem tem perfil ativo no comercial **e** uma linha em
  `pmo.pessoas` com papel (`gestor`, `equipe` ou `financeiro`). O perfil `planejamento` do comercial serve para quem
  só usa o PMO.
- **App**: Vite + React + TypeScript, em `src`. Rotas por hash (`#/quadro`, `#/acao/<id>`, `#/projetos/<id>`…).
- **Funções** (Deno, em `supabase/functions`):
  - `pmo-lembretes`: avisos no Slack (DM, canais dos projetos, resumo do dia e da semana). Roda a cada 15 minutos
    em dias úteis. `{"modo":"testar"}` mostra o que sairia sem enviar (botão **Testar agora** na tela Lembretes).
  - `pmo-inbox`: classifica as reuniões que o comercial já leu e, nas que vão para o PMO, pede ao Claude sugestões
    de ação. Roda aos 10 e 40 minutos de cada hora. Nada entra no plano sem aprovação no inbox.

## Para colocar no ar

Na ordem:

1. **Migrations**: rode os arquivos de `supabase/migrations` no SQL Editor do projeto do comercial, na ordem dos
   nomes, o primeiro sozinho (um valor novo de enum só pode ser usado depois de gravado). **Não use `supabase db push`
   a partir deste repositório**: o histórico de migrations do projeto é do comercial, e registrar as do PMO ali quebra
   o `db push` de lá. Todas já estão em produção (as duas últimas desde 24/12/2026). Elas não mexem nas tabelas do comercial, só acrescentam o
   perfil `planejamento`.
2. **API**: o schema `pmo` foi exposto por SQL em 22/12/2026
   (`alter role authenticator set pgrst.db_schemas = 'public, graphql_public, pmo'; notify pgrst, 'reload config';`).
   Enquanto esse ajuste existir, ele vale no lugar do painel: para mudar os schemas em *Data API → Exposed schemas*,
   rode antes `alter role authenticator reset pgrst.db_schemas; notify pgrst, 'reload config';`.
3. **Login**: em *Authentication → URL Configuration*, acrescente o endereço do app novo em *Redirect URLs*
   (por exemplo `https://planejamento.<domínio>/**`).
4. **Vercel**: crie um projeto a partir deste repositório (framework Vite) com as variáveis
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `VITE_COMERCIAL_URL` (veja `.env.example`).
   O `vercel.json` já manda todas as rotas para o `index.html`.
5. **Funções**: `supabase functions deploy pmo-lembretes` e `supabase functions deploy pmo-inbox`.
   Segredos (os dois primeiros já existem no projeto por causa do comercial):
   - `SLACK_BOT_TOKEN` — o mesmo bot do comercial.
   - `ANTHROPIC_API_KEY` — a mesma chave da leitura de reuniões do comercial.
   - `PMO_APP_URL` — opcional: endereço do app nos links dos avisos, se deixar de ser `https://pmo-utmb.vercel.app`.
   - `ANTHROPIC_MODEL` — opcional, para trocar o modelo do inbox.
6. **Agendamentos**: a migration `20261229120500_pmo_agendamentos.sql` cria os dois agendamentos no `pg_cron`, usando `app.chamar_funcao` como
   o comercial. Se as funções ainda não estiverem publicadas quando a migration rodar, os primeiros disparos falham
   sem efeito.
7. **Slack**: crie `#planejamento-2027` e os canais dos projetos, e convide o bot em todos
   (`/invite @<bot>`). Sem o convite, o aviso aparece em Lembretes como “canal não encontrado”.
8. **Pessoas**: em **Áreas e pessoas**, confira o e-mail da Giovana e libere o login dela (o e-mail ainda não
   estava definido), e preencha o ID do Slack de cada pessoa se o bot não achar pelo e-mail.

## Em aberto

- Os templates além de viagem UTMB e lançamento estão com etapas de exemplo: revise na tela Templates.
- A carga inicial reproduz o protótipo (projetos, marcos e primeiras ações). Datas com status *proposta*
  ainda não estão confirmadas.
- O inbox lê o resumo, as decisões e as tarefas sugeridas que o comercial já extraiu de cada reunião, não as
  notas completas do Google. Se faltar contexto nas sugestões, dá para passar a ler as notas pelo `notas_doc_id`.

## Desenvolvimento

```bash
npm install
cp .env.example .env.local   # preencha a chave anon
npm run dev
npm run build                # typecheck + build
```

Testes do banco (Postgres local, sem tocar no Supabase de produção): aplicam as migrations sobre um esboço das
tabelas do comercial (`supabase/tests/stub_comercial.sql`) e rodam `supabase/tests/testes_pmo.sql`.

```bash
PGHOST=/tmp PGPORT=5432 PGUSER=postgres scripts/testar-migrations.sh
```
