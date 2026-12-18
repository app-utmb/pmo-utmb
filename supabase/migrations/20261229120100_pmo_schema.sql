-- PMO da UTMB Brasil: schema próprio, ao lado do comercial, no mesmo projeto Supabase.
-- Nada aqui altera tabela do comercial. O PMO só lê editions, events, meetings, companies, profiles e tasks,
-- e grava no activity_log (histórico) e em tasks (sugestão de reunião aprovada como pendência comercial).
create schema if not exists pmo;
comment on schema pmo is 'PMO da UTMB Brasil: projetos do ano, marcos, ações, templates, lembretes e inbox de reuniões.';

grant usage on schema pmo to authenticated, service_role;

-- ---------- tipos ----------
create type pmo.tipo_item as enum ('evento', 'viagem', 'entrega', 'meta');
comment on type pmo.tipo_item is 'Tipo no calendário: Evento (a equipe produz ou apresenta), Viagem (ida a outra prova), Entrega (trabalho com prazo), Meta (alvo do comercial).';

create type pmo.modelo_projeto as enum ('prova_propria', 'evento_teste', 'ativacao', 'viagem_utmb', 'reconhecimento', 'lancamento', 'outro');
comment on type pmo.modelo_projeto is 'Modelo de checklist do projeto. Convive com o tipo do calendário.';

create type pmo.status_projeto as enum ('proposta', 'a_confirmar', 'confirmado', 'concluido', 'cancelado');
create type pmo.status_acao as enum ('backlog', 'em_andamento', 'em_aprovacao', 'concluido', 'cancelado');
create type pmo.origem_acao as enum ('manual', 'template', 'reuniao', 'slack');
create type pmo.papel as enum ('gestor', 'equipe', 'financeiro');
comment on type pmo.papel is 'gestor: tudo. equipe: vê tudo, edita as próprias ações e as que apoia, cria ações nos projetos em que participa. financeiro: equipe + ações de Financeiro e custos de viagem.';
create type pmo.destino_reuniao as enum ('pmo', 'comercial', 'nao_entra');
create type pmo.status_sugestao as enum ('pendente', 'aprovada', 'editada', 'ignorada');

-- ---------- pessoas e áreas ----------
create table pmo.pessoas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  apelido text not null,
  email citext unique,
  profile_id uuid unique references public.profiles (id) on delete set null,
  papel pmo.papel,
  aprova_todas_sugestoes boolean not null default false,
  recebe_resumo_semana boolean not null default false,
  slack_user_id text,
  silencio_inicio time not null default '19:00',
  silencio_fim time not null default '08:00',
  ativo boolean not null default true,
  ordem int not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table pmo.pessoas is 'Equipe do PMO, com ou sem login. Sem papel: só recebe lembretes no Slack.';
comment on column pmo.pessoas.papel is 'Acesso ao sistema. Vazio: sem login, só lembretes.';
comment on column pmo.pessoas.aprova_todas_sugestoes is 'Aprova sugestões de qualquer reunião do inbox, não só das que organizou.';

create table pmo.areas (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  cobre text,
  responsavel_id uuid references pmo.pessoas (id) on delete set null,
  apoio_ids uuid[] not null default '{}',
  slack_canal text,
  ordem int not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table pmo.areas is 'Áreas responsáveis. Ação sem dono vai para o responsável da área; sem responsável, para quem aprova tudo (Phi).';

-- ---------- projetos e marcos ----------
create table pmo.projetos (
  id uuid primary key default gen_random_uuid(),
  codigo text unique,
  nome text not null,
  tipo pmo.tipo_item not null,
  modelo pmo.modelo_projeto,
  edition_id uuid references public.editions (id) on delete set null,
  event_id uuid references public.events (id) on delete set null,
  inicio date,
  fim date,
  quando_texto text,
  local text,
  status pmo.status_projeto not null default 'proposta',
  dono_id uuid references pmo.pessoas (id) on delete set null,
  slack_canal text,
  slack_canal_id text,
  cor text,
  descricao text,
  data_ancora date,
  ordem int not null default 0,
  criado_por uuid,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint projeto_periodo check (fim is null or inicio is null or fim >= inicio)
);
comment on column pmo.projetos.quando_texto is 'Data como foi combinada quando ainda é vaga, ex.: "janeiro ou fevereiro".';
comment on column pmo.projetos.data_ancora is 'Data de onde o template conta os prazos (ex.: ida da viagem).';
comment on column pmo.projetos.slack_canal is 'Canal do projeto sem #. Vazio: avisos vão para o #planejamento-2027.';

create table pmo.marcos (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references pmo.projetos (id) on delete cascade,
  nome text not null,
  tipo pmo.tipo_item not null default 'entrega',
  data date,
  data_fim date,
  data_texto text,
  event_id uuid references public.events (id) on delete set null,
  edition_meta text check (edition_meta in ('contratos', 'parcelas')),
  status pmo.status_projeto not null default 'proposta',
  critico boolean not null default false,
  no_calendario boolean not null default true,
  responsavel_id uuid references pmo.pessoas (id) on delete set null,
  observacao text,
  ordem int not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table pmo.marcos is 'Datas que mandam no plano. Com event_id a data vem do evento do comercial; com edition_meta, da meta da edição.';

-- ---------- ações ----------
create table pmo.acoes (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references pmo.projetos (id) on delete cascade,
  marco_id uuid references pmo.marcos (id) on delete set null,
  area_id uuid references pmo.areas (id) on delete set null,
  titulo text not null check (length(trim(titulo)) > 0),
  descricao text,
  responsavel_id uuid references pmo.pessoas (id) on delete set null,
  apoio_ids uuid[] not null default '{}',
  inicio date,
  prazo date,
  status pmo.status_acao not null default 'backlog',
  travada boolean not null default false,
  motivo_travamento text,
  travada_em timestamptz,
  prioridade smallint not null default 3 check (prioridade between 1 and 3),
  link text,
  valor_previsto numeric(14,2),
  valor_real numeric(14,2),
  origem pmo.origem_acao not null default 'manual',
  template_item_id uuid,
  sugestao_id uuid,
  company_id uuid references public.companies (id) on delete set null,
  deal_id uuid references public.deals (id) on delete set null,
  concluida_em timestamptz,
  ordem int not null default 0,
  criado_por uuid,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint acao_periodo check (prazo is null or inicio is null or prazo >= inicio)
);
comment on table pmo.acoes is 'O que precisa ser feito. Nasce no Backlog com prioridade 3. Travada é marca, não coluna.';
create index acoes_projeto on pmo.acoes (projeto_id);
create index acoes_responsavel on pmo.acoes (responsavel_id) where status not in ('concluido', 'cancelado');
create index acoes_prazo on pmo.acoes (prazo) where status not in ('concluido', 'cancelado');

create table pmo.dependencias (
  acao_id uuid not null references pmo.acoes (id) on delete cascade,
  depende_de_id uuid not null references pmo.acoes (id) on delete cascade,
  primary key (acao_id, depende_de_id),
  check (acao_id <> depende_de_id)
);
comment on table pmo.dependencias is 'Ação que só começa depois de outra.';

create table pmo.participantes (
  projeto_id uuid not null references pmo.projetos (id) on delete cascade,
  pessoa_id uuid not null references pmo.pessoas (id) on delete cascade,
  ida date,
  volta date,
  funcao text,
  custo_previsto numeric(14,2),
  custo_real numeric(14,2),
  primary key (projeto_id, pessoa_id)
);
comment on table pmo.participantes is 'Quem vai em cada viagem ou evento, com os custos previstos e reais.';

create table pmo.comentarios (
  id uuid primary key default gen_random_uuid(),
  acao_id uuid not null references pmo.acoes (id) on delete cascade,
  pessoa_id uuid references pmo.pessoas (id) on delete set null,
  texto text not null check (length(trim(texto)) > 0),
  mencoes uuid[] not null default '{}',
  criado_em timestamptz not null default now()
);
create index comentarios_acao on pmo.comentarios (acao_id);

create table pmo.anexos (
  id uuid primary key default gen_random_uuid(),
  acao_id uuid not null references pmo.acoes (id) on delete cascade,
  nome text not null,
  caminho text not null unique,
  tamanho bigint,
  tipo text,
  enviado_por uuid references pmo.pessoas (id) on delete set null,
  criado_em timestamptz not null default now()
);
comment on column pmo.anexos.caminho is 'Caminho no bucket pmo-anexos do Supabase Storage: <acao_id>/<arquivo>.';
create index anexos_acao on pmo.anexos (acao_id);

-- ---------- templates ----------
create table pmo.templates (
  id uuid primary key default gen_random_uuid(),
  modelo pmo.modelo_projeto not null unique,
  nome text not null,
  ancora text not null,
  descricao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table pmo.template_itens (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references pmo.templates (id) on delete cascade,
  titulo text not null,
  area_id uuid references pmo.areas (id) on delete set null,
  responsavel_id uuid references pmo.pessoas (id) on delete set null,
  responsavel_texto text,
  dias_ancora int not null,
  duracao_dias int not null default 1 check (duracao_dias >= 1),
  depende_de_item_id uuid references pmo.template_itens (id) on delete set null,
  prioridade smallint not null default 3 check (prioridade between 1 and 3),
  ordem int not null default 0
);
comment on column pmo.template_itens.dias_ancora is 'Prazo em dias em relação à data âncora: -60 é 60 dias antes, 7 é 7 dias depois.';
comment on column pmo.template_itens.responsavel_texto is 'Quando o responsável é um papel, ex.: "cada viajante". Vazio usa o responsável da área.';

-- ---------- lembretes ----------
create table pmo.regras_lembrete (
  chave text primary key,
  nome text not null,
  para text not null,
  quando text not null,
  destino text not null,
  hora time,
  ativa boolean not null default true,
  ordem int not null default 0,
  atualizado_em timestamptz not null default now()
);
comment on table pmo.regras_lembrete is 'Regras de aviso no Slack, ligadas ou desligadas na tela Lembretes. hora vale para os resumos.';

create table pmo.lembretes_enviados (
  id bigserial primary key,
  regra text not null,
  acao_id uuid references pmo.acoes (id) on delete cascade,
  item_id uuid,
  pessoa_id uuid references pmo.pessoas (id) on delete set null,
  canal text not null,
  dia date not null default app.hoje(),
  resultado text not null default 'enviado',
  texto text,
  enviado_em timestamptz not null default now()
);
comment on table pmo.lembretes_enviados is 'O que já saiu no Slack. No máximo um aviso por ação por dia.';
create unique index lembretes_um_por_acao_dia on pmo.lembretes_enviados (acao_id, dia) where acao_id is not null and resultado = 'enviado';
create unique index lembretes_item_dia on pmo.lembretes_enviados (regra, coalesce(item_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(pessoa_id, '00000000-0000-0000-0000-000000000000'::uuid), dia)
  where acao_id is null and resultado = 'enviado';
create index lembretes_regra_acao on pmo.lembretes_enviados (regra, acao_id);

-- ---------- inbox de reuniões ----------
create table pmo.reunioes (
  meeting_id uuid primary key references public.meetings (id) on delete cascade,
  destino pmo.destino_reuniao not null,
  motivo text not null,
  duvida boolean not null default false,
  aviso text,
  processada_em timestamptz,
  erro text,
  decidido_por uuid references pmo.pessoas (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table pmo.reunioes is 'Destino de cada reunião lida pelo comercial: inbox do PMO, comercial ou não entra.';

create table pmo.regras_destino (
  titulo_normalizado text primary key,
  destino pmo.destino_reuniao not null,
  criado_por uuid references pmo.pessoas (id) on delete set null,
  criado_em timestamptz not null default now()
);
comment on table pmo.regras_destino is 'Correções do destino feitas no inbox: reunião com o mesmo título segue o mesmo caminho.';

create table pmo.sugestoes (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  destino pmo.destino_reuniao not null default 'pmo' check (destino in ('pmo', 'comercial')),
  titulo text not null,
  descricao text,
  trecho text,
  projeto_id uuid references pmo.projetos (id) on delete set null,
  area_id uuid references pmo.areas (id) on delete set null,
  responsavel_id uuid references pmo.pessoas (id) on delete set null,
  company_id uuid references public.companies (id) on delete set null,
  prazo date,
  prazo_conferir boolean not null default false,
  nota text,
  status pmo.status_sugestao not null default 'pendente',
  decidido_por uuid references pmo.pessoas (id) on delete set null,
  decidido_em timestamptz,
  acao_id uuid references pmo.acoes (id) on delete set null,
  task_id uuid references public.tasks (id) on delete set null,
  ordem int not null default 0,
  criado_em timestamptz not null default now()
);
comment on table pmo.sugestoes is 'Ações sugeridas a partir da transcrição. Nada vira ação sem aprovação de quem organizou a reunião (ou de quem aprova tudo).';
create index sugestoes_meeting on pmo.sugestoes (meeting_id);
alter table pmo.acoes add constraint acoes_sugestao_fk foreign key (sugestao_id) references pmo.sugestoes (id) on delete set null;
alter table pmo.acoes add constraint acoes_template_item_fk foreign key (template_item_id) references pmo.template_itens (id) on delete set null;

-- ---------- datas resolvidas ----------
-- Marco ligado a evento ou meta da edição usa a data do comercial: muda num lugar, muda no outro.
-- A view roda com o dono (não com quem consulta) porque o perfil 'planejamento' não lê events nem editions;
-- o filtro pmo.tem_acesso() é aplicado na migration de permissões.
create view pmo.v_marcos as
select m.id, m.projeto_id, m.nome, m.tipo,
       coalesce(case m.edition_meta when 'contratos' then ed.meta_contratos_ate when 'parcelas' then ed.meta_parcelas_ate end, ev.data_inicio, m.data) as data,
       case when m.edition_meta is null then coalesce(ev.data_fim, m.data_fim) end as data_fim,
       m.data_texto, m.event_id, m.edition_meta, m.status, m.critico, m.no_calendario, m.responsavel_id, m.observacao, m.ordem,
       (m.event_id is not null or m.edition_meta is not null) as data_do_comercial
  from pmo.marcos m
  join pmo.projetos p on p.id = m.projeto_id
  left join public.events ev on ev.id = m.event_id
  left join public.editions ed on ed.id = coalesce(p.edition_id, ev.edition_id);

-- ---------- gatilhos ----------
create function pmo.tocar_atualizado_em() returns trigger language plpgsql set search_path = '' as $$
begin
  new.atualizado_em := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['pessoas', 'areas', 'projetos', 'marcos', 'acoes', 'templates', 'regras_lembrete', 'reunioes'] loop
    execute format('create trigger tocar_atualizado_em before update on pmo.%I for each row execute function pmo.tocar_atualizado_em()', t);
  end loop;
end $$;

create function pmo.acao_antes_gravar() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'concluido' and (tg_op = 'INSERT' or old.status is distinct from 'concluido') then
    new.concluida_em := now();
    new.travada := false;
  elsif new.status <> 'concluido' then
    new.concluida_em := null;
  end if;
  if new.travada and (tg_op = 'INSERT' or not old.travada) then
    new.travada_em := now();
  elsif not new.travada then
    new.travada_em := null;
    new.motivo_travamento := null;
  end if;
  if tg_op = 'INSERT' and new.criado_por is null then
    new.criado_por := (select auth.uid());
  end if;
  return new;
end $$;
create trigger antes_gravar before insert or update on pmo.acoes for each row execute function pmo.acao_antes_gravar();

-- Dependência não pode fechar ciclo (A depende de B que depende de A).
create function pmo.dependencia_sem_ciclo() returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (
    with recursive cadeia (id) as (
      select d.depende_de_id from pmo.dependencias d where d.acao_id = new.depende_de_id
      union
      select d.depende_de_id from pmo.dependencias d join cadeia c on d.acao_id = c.id
    )
    select 1 from cadeia where id = new.acao_id
  ) or new.depende_de_id = new.acao_id then
    raise exception 'Essa dependência criaria um ciclo.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger sem_ciclo before insert or update on pmo.dependencias for each row execute function pmo.dependencia_sem_ciclo();

-- Histórico no mesmo activity_log do comercial, com autor e origem.
create function pmo.registrar_atividade() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  antes jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  depois jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  autor uuid := (select auth.uid());
begin
  if tg_op = 'UPDATE' and (antes - 'atualizado_em') = (depois - 'atualizado_em') then
    return null;
  end if;
  insert into public.activity_log (entidade, entidade_id, company_id, deal_id, acao, antes, depois, autor_id, autor_nome, origem)
  values ('pmo.' || tg_table_name, (coalesce(depois, antes) ->> 'id')::uuid,
          (coalesce(depois, antes) ->> 'company_id')::uuid, (coalesce(depois, antes) ->> 'deal_id')::uuid,
          lower(tg_op), antes, depois, autor, (select p.nome from public.profiles p where p.id = autor), app.origem_atual());
  return null;
end $$;
create trigger historico after insert or update or delete on pmo.projetos for each row execute function pmo.registrar_atividade();
create trigger historico after insert or update or delete on pmo.marcos for each row execute function pmo.registrar_atividade();
create trigger historico after insert or update or delete on pmo.acoes for each row execute function pmo.registrar_atividade();
