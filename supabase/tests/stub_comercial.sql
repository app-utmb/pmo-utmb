-- Esboço mínimo do Supabase e do sistema comercial, só para testar as migrations do PMO num Postgres local.
-- Não roda em produção. Reproduz as peças que o PMO usa: papéis, auth, storage, cron, net e as tabelas do comercial.
create extension if not exists citext;
create extension if not exists pgcrypto;

do $$ begin
  create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin
  create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin
  create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;

create schema if not exists auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;

create schema if not exists storage;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;

create schema if not exists cron;
create table cron.job (jobid serial primary key, jobname text unique, schedule text, command text, active boolean default true);
create function cron.schedule(p_nome text, p_quando text, p_comando text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (p_nome, p_quando, p_comando)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid
$$;
create function cron.unschedule(p_nome text) returns boolean language sql as $$
  delete from cron.job where jobname = p_nome returning true
$$;

create schema if not exists app;
create type public.perfil as enum ('admin', 'comercial', 'financeiro', 'producao_expo', 'produtor_area');
create type public.area as enum ('comercial', 'financeiro', 'producao_expo');
create type public.status_pendencia as enum ('aberta', 'concluida', 'cancelada');
create type public.origem_pendencia as enum ('manual', 'regra', 'reuniao', 'slack');
create type public.origem_atividade as enum ('app', 'slack', 'reuniao', 'sistema');
create type public.origem_reuniao as enum ('gemini', 'manual');
create type public.status_edicao as enum ('planejamento', 'ativa', 'encerrada');
create type public.tipo_evento as enum ('principal', 'ativacao');

create table public.profiles (id uuid primary key, email citext not null, nome text not null, perfil public.perfil not null, ativo boolean not null default true);
create table public.allowed_emails (email citext primary key, nome text, perfil public.perfil not null default 'produtor_area', criado_por uuid, criado_em timestamptz not null default now(), destination_ids uuid[] not null default '{}');
create table public.editions (id uuid primary key default gen_random_uuid(), ano int not null, nome text not null, status public.status_edicao not null default 'planejamento', padrao boolean not null default false, meta_contratos_ate date not null, meta_parcelas_ate date not null);
create table public.events (id uuid primary key default gen_random_uuid(), edition_id uuid not null references public.editions, nome text not null, tipo public.tipo_evento not null, data_inicio date, data_fim date, local text, ordem int not null default 0);
create table public.companies (id uuid primary key default gen_random_uuid(), nome_fantasia text not null, dominios_email text[] not null default '{}');
create table public.company_contacts (id uuid primary key default gen_random_uuid(), company_id uuid references public.companies, email citext);
create table public.deals (id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies, edition_id uuid references public.editions);
create table public.meetings (
  id uuid primary key default gen_random_uuid(), origem public.origem_reuniao not null, titulo text not null, data timestamptz not null,
  organizador_id uuid, organizador_email citext, convidados citext[] not null default '{}', resumo text, decisoes text[] not null default '{}',
  tasks_sugeridas jsonb not null default '[]', notas_url text, company_id uuid references public.companies, deal_id uuid references public.deals,
  processada_em timestamptz, notas_doc_id text, conexao_id uuid, erro text, vinculo text, criado_em timestamptz not null default now()
);
create table public.tasks (
  id uuid primary key default gen_random_uuid(), company_id uuid, deal_id uuid, titulo text not null, descricao text, area public.area not null,
  responsavel_id uuid, prazo date, status public.status_pendencia not null default 'aberta', origem public.origem_pendencia not null default 'manual',
  origem_link text, regra text, meeting_id uuid, concluida_em timestamptz, criado_por uuid, criado_em timestamptz not null default now()
);
create table public.activity_log (
  id bigserial primary key, entidade text not null, entidade_id uuid, company_id uuid, deal_id uuid, acao text not null, antes jsonb, depois jsonb,
  texto text, link text, autor_id uuid, autor_nome text, origem public.origem_atividade not null default 'app', criado_em timestamptz not null default now()
);

create function app.hoje() returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function app.perfil() returns public.perfil language sql stable security definer as $$
  select p.perfil from public.profiles p where p.id = (select auth.uid()) and p.ativo
$$;
create function app.tem_perfil(variadic perfis public.perfil[]) returns boolean language sql stable security definer as $$
  select coalesce(app.perfil() = any (perfis), false)
$$;
create function app.e_equipe() returns boolean language sql stable security definer as $$
  select app.tem_perfil('admin', 'comercial', 'financeiro', 'producao_expo')
$$;
create function app.e_servidor() returns boolean language sql stable as $$
  select current_user in ('postgres', 'service_role') and auth.uid() is null
$$;
create function app.origem_atual() returns public.origem_atividade language sql stable as $$
  select coalesce(nullif(current_setting('app.origem', true), ''), 'app')::public.origem_atividade
$$;
create function app.nome_normalizado(p text) returns text language sql immutable as $$
  select regexp_replace(lower(translate(coalesce(p, ''),
    'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
    'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN')), '[^a-z0-9]', '', 'g')
$$;
create function app.dominio_equipe() returns text language sql immutable as $$ select 'byutmb.com.br' $$;
create function app.empresa_dos_emails(p_emails text[]) returns uuid language sql stable security definer as $$
  with e as (
    select lower(x) as email, split_part(lower(x), '@', 2) as dominio from unnest(p_emails) x
     where position('@' in x) > 0 and split_part(lower(x), '@', 2) <> app.dominio_equipe()
  ), achados as (
    select cc.company_id, 2 as peso from public.company_contacts cc join e on lower(cc.email::text) = e.email
    union all
    select c.id, 1 from public.companies c join e on e.dominio = any (select lower(d) from unnest(c.dominios_email) d)
  )
  select company_id from achados group by company_id order by sum(peso) desc, company_id limit 1
$$;
create function app.chamar_funcao(p_nome text, p_corpo jsonb default '{}') returns bigint language sql as $$ select null::bigint $$;

-- Dados como estão no comercial (nomes e perfis; e-mails fictícios)
insert into public.allowed_emails (email, nome, perfil) values
  ('phi@byutmb.com.br', 'Phi', 'admin'), ('rafa@byutmb.com.br', 'Rafael', 'admin'),
  ('ana@byutmb.com.br', 'Ana', 'financeiro'), ('fernanda@byutmb.com.br', 'Fernanda', 'producao_expo');
insert into auth.users (id, email) values
  ('2be6e129-8bef-4e16-80c9-06f356374143', 'phi@byutmb.com.br'), ('84488e6c-caab-4683-8daa-bce35d65dce9', 'rafa@byutmb.com.br'),
  ('26b7014d-b4a2-4dcd-94eb-90cdfc87f421', 'ana@byutmb.com.br');
insert into public.profiles (id, email, nome, perfil) values
  ('2be6e129-8bef-4e16-80c9-06f356374143', 'phi@byutmb.com.br', 'Philipp Hoffrichter', 'admin'),
  ('84488e6c-caab-4683-8daa-bce35d65dce9', 'rafa@byutmb.com.br', 'Rafael Miranda', 'admin'),
  ('26b7014d-b4a2-4dcd-94eb-90cdfc87f421', 'ana@byutmb.com.br', 'Ana Carolina Alcântara', 'financeiro');
insert into public.editions (id, ano, nome, status, padrao, meta_contratos_ate, meta_parcelas_ate) values
  ('d29eb33a-313d-472c-8627-d204e65ccfce', 2027, 'Edição 2027', 'ativa', true, '2027-04-30', '2027-08-31');
insert into public.events (id, edition_id, nome, tipo, data_inicio, data_fim) values
  ('cb87f6d5-b199-4406-b81a-0a3b4230edc1', 'd29eb33a-313d-472c-8627-d204e65ccfce', 'Paraty', 'principal', '2027-09-23', '2027-09-26'),
  ('4eed4581-121b-4c21-8977-6f9ce04c5ac8', 'd29eb33a-313d-472c-8627-d204e65ccfce', 'Voturuna', 'ativacao', null, null),
  ('68b94244-2d1a-4e2f-9694-3bea4e87cfab', 'd29eb33a-313d-472c-8627-d204e65ccfce', 'Ouro Preto', 'ativacao', null, null),
  ('592a2045-245a-48bc-b797-02f334967d1d', 'd29eb33a-313d-472c-8627-d204e65ccfce', 'Camp', 'ativacao', null, null);
insert into public.companies (id, nome_fantasia, dominios_email) values
  ('11111111-1111-1111-1111-111111111111', 'Fasano', '{fasano.com.br}'),
  ('22222222-2222-2222-2222-222222222222', 'Coros', '{coros.com}');
insert into public.meetings (origem, titulo, data, organizador_id, resumo, company_id) values
  ('gemini', 'Rafa e Phi', '2026-12-09 16:30+00', '2be6e129-8bef-4e16-80c9-06f356374143', 'Expositores, identidade visual e 5 anos.', null),
  ('gemini', 'Fasano + UTMB', '2026-12-07 18:00+00', '84488e6c-caab-4683-8daa-bce35d65dce9', 'Proposta Fasano.', null),
  ('gemini', 'Reunião comercial UTMB', '2026-11-30 13:00+00', '2be6e129-8bef-4e16-80c9-06f356374143', 'Captação de 2027.', null),
  ('gemini', 'Social Semanal', '2026-12-10 18:30+00', '2be6e129-8bef-4e16-80c9-06f356374143', 'Relatório do Instagram.', null),
  ('gemini', 'Alinhamento Coros', '2026-12-11 18:30+00', '84488e6c-caab-4683-8daa-bce35d65dce9', 'Coros em Chamonix.', '22222222-2222-2222-2222-222222222222');

-- Permissões como no Supabase (o RLS do comercial não é reproduzido aqui)
grant usage on schema public, app, auth, storage to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant select, insert, update, delete on storage.objects to authenticated;
grant usage on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema app, auth to authenticated, service_role;
