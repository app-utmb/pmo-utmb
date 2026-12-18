-- PMO: templates, Minha semana, inbox de reuniões e lembretes.

create table pmo.config (
  chave text primary key,
  valor text not null,
  descricao text
);
alter table pmo.config enable row level security;
create policy ler on pmo.config for select to authenticated using (pmo.tem_acesso());
create policy gestor_altera on pmo.config for update to authenticated using (pmo.e_gestor()) with check (pmo.e_gestor());
grant select, update on pmo.config to authenticated;
grant all on pmo.config to service_role;
insert into pmo.config (chave, valor, descricao) values
  ('canal_central', 'planejamento-2027', 'Canal central do PMO no Slack, sem #. Recebe o resumo da semana e os avisos dos projetos sem canal próprio.'),
  ('inbox_desde', '2026-11-30', 'Reuniões a partir desta data entram no inbox.');

create function pmo.canal_central() returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select valor from pmo.config where chave = 'canal_central'), 'planejamento-2027')
$$;

-- Quem aprova tudo (Phi). Também recebe o que não tem dono.
create function pmo.pessoa_padrao() returns uuid language sql stable security definer set search_path = '' as $$
  select id from pmo.pessoas where aprova_todas_sugestoes and ativo order by ordem limit 1
$$;

-- Dias úteis (segunda a sexta) depois de a, até b inclusive.
create function pmo.dias_uteis_entre(a date, b date) returns int language sql immutable set search_path = '' as $$
  select count(*)::int from generate_series(a + 1, b, interval '1 day') d where extract(isodow from d) < 6
$$;

-- ---------- templates ----------
-- Cria as ações do template do modelo do projeto, com prazos contados da data âncora.
-- Itens já aplicados neste projeto não se repetem. Toda ação nasce no Backlog.
create function pmo.aplicar_template(p_projeto uuid, p_ancora date default null) returns int
language plpgsql security definer set search_path = '' as $$
declare
  pj pmo.projetos;
  tp pmo.templates;
  it pmo.template_itens;
  v_ancora date;
  v_prazo date;
  v_id uuid;
  mapa jsonb := '{}';
  n int := 0;
begin
  select * into pj from pmo.projetos where id = p_projeto;
  if pj.id is null then
    raise exception 'Projeto não encontrado.' using errcode = 'P0002';
  end if;
  if not (pmo.e_gestor() or pmo.e_dono_projeto(p_projeto)) then
    raise exception 'Só o Phi, a Rafa ou o dono do projeto aplicam o template.' using errcode = '42501';
  end if;
  select * into tp from pmo.templates where modelo = pj.modelo;
  if tp.id is null then
    raise exception 'Não há template para o modelo deste projeto.' using errcode = 'P0001';
  end if;
  v_ancora := coalesce(p_ancora, pj.data_ancora, pj.inicio);
  if v_ancora is null then
    raise exception 'Informe a data âncora (%).', tp.ancora using errcode = 'P0001';
  end if;
  update pmo.projetos set data_ancora = v_ancora where id = p_projeto;

  for it in select * from pmo.template_itens where template_id = tp.id order by dias_ancora, ordem loop
    select id into v_id from pmo.acoes where projeto_id = p_projeto and template_item_id = it.id;
    if v_id is null then
      v_prazo := v_ancora + it.dias_ancora;
      insert into pmo.acoes (projeto_id, area_id, titulo, descricao, responsavel_id, inicio, prazo, prioridade, origem, template_item_id)
      values (p_projeto, it.area_id, it.titulo,
              case when it.responsavel_texto is not null then 'Responsável: ' || it.responsavel_texto end,
              coalesce(it.responsavel_id, (select a.responsavel_id from pmo.areas a where a.id = it.area_id), pmo.pessoa_padrao()),
              v_prazo - (it.duracao_dias - 1), v_prazo, it.prioridade, 'template', it.id)
      returning id into v_id;
      n := n + 1;
    end if;
    mapa := mapa || jsonb_build_object(it.id::text, v_id);
  end loop;

  insert into pmo.dependencias (acao_id, depende_de_id)
  select (mapa ->> it2.id::text)::uuid, (mapa ->> it2.depende_de_item_id::text)::uuid
    from pmo.template_itens it2
   where it2.template_id = tp.id and it2.depende_de_item_id is not null and mapa ? it2.depende_de_item_id::text
  on conflict do nothing;
  return n;
end $$;

-- A data âncora mudou: move junto as ações do template que ainda estão no Backlog.
create function pmo.mover_acoes_do_template(p_projeto uuid, p_nova_ancora date) returns int
language plpgsql security definer set search_path = '' as $$
declare
  antiga date;
  delta int;
  n int;
begin
  if not (pmo.e_gestor() or pmo.e_dono_projeto(p_projeto)) then
    raise exception 'Só o Phi, a Rafa ou o dono do projeto movem as ações.' using errcode = '42501';
  end if;
  select data_ancora into antiga from pmo.projetos where id = p_projeto;
  if antiga is null or p_nova_ancora is null then
    update pmo.projetos set data_ancora = p_nova_ancora where id = p_projeto;
    return 0;
  end if;
  delta := p_nova_ancora - antiga;
  update pmo.acoes set inicio = inicio + delta, prazo = prazo + delta
   where projeto_id = p_projeto and origem = 'template' and status = 'backlog';
  get diagnostics n = row_count;
  update pmo.projetos set data_ancora = p_nova_ancora where id = p_projeto;
  return n;
end $$;

-- ---------- Minha semana ----------
-- Ações do PMO e pendências do comercial da pessoa: atrasadas, vencendo em 7 dias e as que destravam outra ação.
create function pmo.minha_semana(p_pessoa uuid default null)
returns table (origem text, id uuid, titulo text, projeto text, projeto_id uuid, prazo date, status text, prioridade int, travada boolean, situacao text, destrava int)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  alvo pmo.pessoas;
  hoje date := app.hoje();
begin
  select * into alvo from pmo.pessoas where id = coalesce(p_pessoa, pmo.eu_id());
  if alvo.id is null or not pmo.tem_acesso() then
    return;
  end if;
  return query
  with minhas as (
    select a.*, (select count(*)::int from pmo.dependencias d join pmo.acoes o on o.id = d.acao_id
                  where d.depende_de_id = a.id and o.status not in ('concluido', 'cancelado')) as n_destrava
      from pmo.acoes a
     where (a.responsavel_id = alvo.id or alvo.id = any (a.apoio_ids))
       and a.status not in ('concluido', 'cancelado')
  )
  select 'pmo'::text, m.id, m.titulo, p.nome, p.id, m.prazo, m.status::text, m.prioridade::int, m.travada,
         case when m.prazo < hoje then 'atrasada' when m.prazo <= hoje + 7 then 'semana' when m.n_destrava > 0 then 'destrava' else 'depois' end,
         m.n_destrava
    from minhas m join pmo.projetos p on p.id = m.projeto_id
   where m.prazo <= hoje + 7 or m.n_destrava > 0 or (m.prazo is null and m.status = 'em_andamento')
  union all
  select 'comercial', t.id, t.titulo, coalesce(c.nome_fantasia, 'Sistema comercial'), null::uuid, t.prazo, t.status::text, null::int, false,
         case when t.prazo < hoje then 'atrasada' else 'semana' end, 0
    from public.tasks t left join public.companies c on c.id = t.company_id
   where alvo.profile_id is not null and t.responsavel_id = alvo.profile_id and t.status = 'aberta'
     and t.prazo is not null and t.prazo <= hoje + 7
  order by 6 nulls last, 8 nulls last;
end $$;

-- ---------- login ----------
-- Libera o login de uma pessoa da equipe só no Planejamento (perfil 'planejamento' no comercial).
create function pmo.liberar_login(p_pessoa uuid, p_email text, p_papel pmo.papel) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(p_email));
  ps pmo.pessoas;
begin
  if not pmo.e_gestor() then
    raise exception 'Só o Phi ou a Rafa liberam login.' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'E-mail inválido.' using errcode = 'P0001';
  end if;
  update pmo.pessoas set email = v_email, papel = p_papel where id = p_pessoa returning * into ps;
  if ps.id is null then
    raise exception 'Pessoa não encontrada.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.profiles where lower(email::text) = v_email)
     and not exists (select 1 from public.allowed_emails where lower(email::text) = v_email) then
    insert into public.allowed_emails (email, nome, perfil) values (v_email, ps.apelido, 'planejamento');
  end if;
  update pmo.pessoas set profile_id = (select id from public.profiles where lower(email::text) = v_email)
   where id = p_pessoa and profile_id is null
     and not exists (select 1 from pmo.pessoas x where x.profile_id = (select id from public.profiles where lower(email::text) = v_email));
end $$;

-- ---------- inbox de reuniões ----------
-- Destino da reunião: correção anterior > empresa do comercial > convidado de empresa > título com UTMB e marca > inbox do PMO.
create function pmo.classificar_reuniao(p_meeting uuid)
returns table (destino pmo.destino_reuniao, motivo text, duvida boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  m public.meetings;
  t text;
  regra pmo.destino_reuniao;
  empresa text;
begin
  select * into m from public.meetings where id = p_meeting;
  if m.id is null then
    return;
  end if;
  t := app.nome_normalizado(m.titulo);
  select r.destino into regra from pmo.regras_destino r where r.titulo_normalizado = t;
  if regra is not null then
    return query select regra, 'Mesmo destino da correção feita antes para este título.'::text, false;
    return;
  end if;
  if m.company_id is not null then
    select nome_fantasia into empresa from public.companies where id = m.company_id;
    return query select 'comercial'::pmo.destino_reuniao, format('Ligada à empresa %s no comercial.', empresa), false;
    return;
  end if;
  select c.nome_fantasia into empresa from public.companies c where c.id = app.empresa_dos_emails(m.convidados::text[]);
  if empresa is not null then
    return query select 'comercial'::pmo.destino_reuniao, format('Convidado da empresa %s, cadastrada no comercial.', empresa), false;
    return;
  end if;
  if t like '%utmb%' then
    select c.nome_fantasia into empresa from public.companies c
     where length(app.nome_normalizado(c.nome_fantasia)) >= 4 and app.nome_normalizado(c.nome_fantasia) not like '%utmb%'
       and position(app.nome_normalizado(c.nome_fantasia) in replace(t, 'utmb', '')) > 0
     order by length(c.nome_fantasia) desc limit 1;
    if empresa is not null then
      return query select 'comercial'::pmo.destino_reuniao, format('Título com UTMB e a marca %s.', empresa), false;
      return;
    end if;
  end if;
  return query select 'pmo'::pmo.destino_reuniao,
    case when t ~ '(comercial|patrocin|exposit|marca|venda)' then 'Assunto comercial sem marca no título: entra no inbox, e cada sugestão vai para o PMO ou para o comercial.'
         else 'Reunião interna ou sem marca no título.' end,
    t ~ '(comercial|patrocin|exposit|marca|venda)';
end $$;

-- Contexto para a IA ligar cada sugestão a projeto, área, pessoa e empresa.
create function pmo.contexto_inbox() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'projetos', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'tipo', p.tipo, 'inicio', p.inicio, 'fim', p.fim, 'quando', p.quando_texto,
                   'marcos', (select coalesce(jsonb_agg(jsonb_build_object('nome', m.nome, 'data', m.data, 'quando', m.data_texto)), '[]') from pmo.v_marcos m where m.projeto_id = p.id))
                   order by p.ordem), '[]') from pmo.projetos p where p.status not in ('concluido', 'cancelado')),
    'areas', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'cobre', a.cobre) order by a.ordem), '[]') from pmo.areas a),
    'pessoas', (select coalesce(jsonb_agg(jsonb_build_object('id', ps.id, 'nome', ps.apelido, 'nome_completo', ps.nome,
                   'areas', (select coalesce(jsonb_agg(a.nome), '[]') from pmo.areas a where a.responsavel_id = ps.id or ps.id = any (a.apoio_ids)))
                   order by ps.ordem), '[]') from pmo.pessoas ps where ps.ativo),
    'empresas', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome_fantasia) order by c.nome_fantasia), '[]') from public.companies c)
  )
  where app.e_servidor()
$$;

create function pmo.pode_aprovar_reuniao(p_meeting uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select app.e_servidor()
      or coalesce((pmo.eu()).aprova_todas_sugestoes, false)
      or exists (select 1 from public.meetings m where m.id = p_meeting and m.organizador_id is not null and m.organizador_id = (pmo.eu()).profile_id)
$$;

-- Aprovar, editar e aprovar, ignorar ou reabrir uma sugestão.
-- Destino PMO: vira ação no Backlog com prioridade 3. Destino comercial: vira pendência no comercial, ligada à empresa.
create function pmo.decidir_sugestao(p_id uuid, p_decisao text, p_campos jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s pmo.sugestoes;
  novo pmo.sugestoes;
  eu pmo.pessoas := pmo.eu();
  v_acao uuid;
  v_task uuid;
  v_resp_profile uuid;
begin
  select * into s from pmo.sugestoes where id = p_id for update;
  if s.id is null then
    raise exception 'Sugestão não encontrada.' using errcode = 'P0002';
  end if;
  if not pmo.pode_aprovar_reuniao(s.meeting_id) then
    raise exception 'Só quem organizou a reunião (ou o Phi) decide estas sugestões.' using errcode = '42501';
  end if;
  perform set_config('app.origem', 'reuniao', true);

  if p_decisao = 'reabrir' then
    if s.status <> 'ignorada' then
      raise exception 'Só dá para reabrir uma sugestão ignorada.' using errcode = 'P0001';
    end if;
    update pmo.sugestoes set status = 'pendente', decidido_por = null, decidido_em = null where id = p_id;
    return jsonb_build_object('status', 'pendente');
  end if;
  if s.status <> 'pendente' then
    raise exception 'Esta sugestão já foi decidida.' using errcode = 'P0001';
  end if;
  if p_decisao = 'ignorar' then
    update pmo.sugestoes set status = 'ignorada', decidido_por = eu.id, decidido_em = now() where id = p_id;
    return jsonb_build_object('status', 'ignorada');
  end if;
  if p_decisao <> 'aprovar' then
    raise exception 'Decisão desconhecida.' using errcode = 'P0001';
  end if;

  novo := s;
  if p_campos ? 'titulo' then novo.titulo := nullif(trim(p_campos ->> 'titulo'), ''); end if;
  if p_campos ? 'descricao' then novo.descricao := nullif(trim(p_campos ->> 'descricao'), ''); end if;
  if p_campos ? 'destino' then novo.destino := (p_campos ->> 'destino')::pmo.destino_reuniao; end if;
  if p_campos ? 'projeto_id' then novo.projeto_id := nullif(p_campos ->> 'projeto_id', '')::uuid; end if;
  if p_campos ? 'area_id' then novo.area_id := nullif(p_campos ->> 'area_id', '')::uuid; end if;
  if p_campos ? 'responsavel_id' then novo.responsavel_id := nullif(p_campos ->> 'responsavel_id', '')::uuid; end if;
  if p_campos ? 'company_id' then novo.company_id := nullif(p_campos ->> 'company_id', '')::uuid; end if;
  if p_campos ? 'prazo' then novo.prazo := nullif(p_campos ->> 'prazo', '')::date; end if;
  if novo.titulo is null then
    raise exception 'Informe o título.' using errcode = 'P0001';
  end if;

  if novo.destino = 'pmo' then
    if novo.projeto_id is null then
      raise exception 'Escolha o projeto da ação.' using errcode = 'P0001';
    end if;
    insert into pmo.acoes (projeto_id, area_id, titulo, descricao, responsavel_id, prazo, origem, sugestao_id, company_id, criado_por)
    values (novo.projeto_id, novo.area_id, novo.titulo,
            concat_ws(E'\n\n', novo.descricao, case when novo.trecho is not null then 'Da reunião: "' || novo.trecho || '"' end),
            coalesce(novo.responsavel_id, (select a.responsavel_id from pmo.areas a where a.id = novo.area_id), pmo.pessoa_padrao()),
            novo.prazo, 'reuniao', s.id, novo.company_id, (select auth.uid()))
    returning id into v_acao;
  else
    select profile_id into v_resp_profile from pmo.pessoas where id = novo.responsavel_id;
    insert into public.tasks (company_id, titulo, descricao, area, responsavel_id, prazo, origem, meeting_id, criado_por)
    values (novo.company_id, novo.titulo, concat_ws(E'\n\n', novo.descricao, case when novo.trecho is not null then 'Da reunião: "' || novo.trecho || '"' end),
            'comercial', v_resp_profile, novo.prazo, 'reuniao', s.meeting_id, (select auth.uid()))
    returning id into v_task;
  end if;

  update pmo.sugestoes set
    titulo = novo.titulo, descricao = novo.descricao, destino = novo.destino, projeto_id = novo.projeto_id, area_id = novo.area_id,
    responsavel_id = novo.responsavel_id, company_id = novo.company_id, prazo = novo.prazo,
    status = case when (novo.titulo, novo.descricao, novo.destino, novo.projeto_id, novo.area_id, novo.responsavel_id, novo.company_id, novo.prazo)
                       is distinct from (s.titulo, s.descricao, s.destino, s.projeto_id, s.area_id, s.responsavel_id, s.company_id, s.prazo)
                  then 'editada' else 'aprovada' end::pmo.status_sugestao,
    decidido_por = eu.id, decidido_em = now(), acao_id = v_acao, task_id = v_task
  where id = p_id;
  return jsonb_build_object('status', 'aprovada', 'acao_id', v_acao, 'task_id', v_task);
end $$;

-- "Mandar para o comercial" (ou trazer de volta): corrige o destino desta reunião e das próximas com o mesmo título.
create function pmo.mudar_destino_reuniao(p_meeting uuid, p_destino pmo.destino_reuniao) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.meetings;
begin
  if not (pmo.e_gestor() or pmo.pode_aprovar_reuniao(p_meeting)) then
    raise exception 'Só quem organizou a reunião, o Phi ou a Rafa mudam o destino.' using errcode = '42501';
  end if;
  select * into m from public.meetings where id = p_meeting;
  insert into pmo.reunioes (meeting_id, destino, motivo, decidido_por)
  values (p_meeting, p_destino, 'Destino escolhido no inbox.', pmo.eu_id())
  on conflict (meeting_id) do update set destino = excluded.destino, motivo = excluded.motivo, decidido_por = excluded.decidido_por, duvida = false;
  insert into pmo.regras_destino (titulo_normalizado, destino, criado_por)
  values (app.nome_normalizado(m.titulo), p_destino, pmo.eu_id())
  on conflict (titulo_normalizado) do update set destino = excluded.destino, criado_por = excluded.criado_por, criado_em = now();
  if p_destino <> 'pmo' then
    update pmo.sugestoes set status = 'ignorada', nota = 'Reunião enviada ao comercial.', decidido_por = pmo.eu_id(), decidido_em = now()
     where meeting_id = p_meeting and status = 'pendente';
  end if;
end $$;

-- ---------- lembretes ----------
-- Avisos do momento, no máximo um por ação por dia. Ordem de prioridade: travada, atraso persistente, atrasada, prazo chegando.
-- destino: 'dm' (mensagem direta para pessoa_id) ou o nome do canal, sem #.
create function pmo.lembretes_pendentes()
returns table (regra text, acao_id uuid, item_id uuid, pessoa_id uuid, destino text, mencionar uuid[], titulo text, texto text, link text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  hoje date := app.hoje();
begin
  if not app.e_servidor() then
    raise exception 'Só o servidor.' using errcode = '42501';
  end if;
  return query
  with ativas as (select chave from pmo.regras_lembrete where ativa),
  abertas as (
    select a.*, p.nome as projeto_nome, coalesce(p.slack_canal, pmo.canal_central()) as canal, p.dono_id,
           coalesce(a.responsavel_id, ar.responsavel_id, pmo.pessoa_padrao()) as resp,
           (select count(*)::int from pmo.lembretes_enviados l where l.regra = 'acao_atrasada' and l.acao_id = a.id and l.resultado = 'enviado') as n_atraso,
           (select max(l.dia) from pmo.lembretes_enviados l where l.regra = 'acao_atrasada' and l.acao_id = a.id and l.resultado = 'enviado') as ultimo_atraso
      from pmo.acoes a join pmo.projetos p on p.id = a.projeto_id left join pmo.areas ar on ar.id = a.area_id
     where a.status not in ('concluido', 'cancelado') and p.status not in ('concluido', 'cancelado')
  ),
  por_acao as (
    select 1 as ordem, 'acao_travada'::text as regra, a.id as acao_id, a.id as item_id, null::uuid as pessoa_id, a.canal as destino,
           array_remove(array[a.dono_id, a.resp], null) as mencionar, 'Ação travada'::text as titulo,
           format('%s · %s: %s', a.projeto_nome, a.titulo, coalesce(a.motivo_travamento, 'sem motivo informado')) as texto
      from abertas a
     where a.travada and not exists (select 1 from pmo.lembretes_enviados l where l.regra = 'acao_travada' and l.acao_id = a.id
                                        and l.resultado = 'enviado' and l.enviado_em >= a.travada_em)
    union all
    select 2, 'atraso_persistente', a.id, a.id, coalesce(a.dono_id, pmo.pessoa_padrao()), 'dm', '{}'::uuid[], 'Atraso persistente',
           format('%s · %s venceu em %s e já teve 3 avisos ao responsável.', a.projeto_nome, a.titulo, to_char(a.prazo, 'DD/MM'))
      from abertas a
     where a.prazo < hoje and a.n_atraso >= 3
       and not exists (select 1 from pmo.lembretes_enviados l where l.regra = 'atraso_persistente' and l.acao_id = a.id and l.resultado = 'enviado')
    union all
    select 3, 'acao_atrasada', a.id, a.id, a.resp, 'dm', '{}'::uuid[], 'Ação atrasada',
           format('%s · %s venceu em %s. Aviso %s de 3.', a.projeto_nome, a.titulo, to_char(a.prazo, 'DD/MM'), a.n_atraso + 1)
      from abertas a
     where a.prazo < hoje and a.n_atraso < 3
       and pmo.dias_uteis_entre(coalesce(a.ultimo_atraso, a.prazo), hoje) >= case when a.n_atraso = 0 then 1 else 2 end
    union all
    select 4, 'prazo_chegando', a.id, a.id, a.resp, 'dm', '{}'::uuid[], case when a.prazo = hoje then 'Vence hoje' else 'Prazo em 3 dias' end,
           format('%s · %s vence %s.', a.projeto_nome, a.titulo, case when a.prazo = hoje then 'hoje' else 'em ' || to_char(a.prazo, 'DD/MM') end)
      from abertas a
     where a.prazo in (hoje, hoje + 3)
       and not exists (select 1 from pmo.lembretes_enviados l where l.regra = 'prazo_chegando' and l.acao_id = a.id and l.dia = hoje)
    union all
    select 5, 'acao_aprovada', a.id, a.id, null::uuid, pmo.canal_central(), array_remove(array[a.resp], null), 'Ação nova do inbox',
           format('%s · %s%s', a.projeto_nome, a.titulo, case when a.prazo is not null then ' · até ' || to_char(a.prazo, 'DD/MM') else '' end)
      from abertas a
     where a.origem = 'reuniao' and (a.criado_em at time zone 'America/Sao_Paulo')::date >= hoje - 1
       and not exists (select 1 from pmo.lembretes_enviados l where l.regra = 'acao_aprovada' and l.acao_id = a.id and l.resultado = 'enviado')
  ),
  uma_por_acao as (
    select distinct on (x.acao_id) x.*
      from por_acao x
     where x.regra in (select chave from ativas)
       and not exists (select 1 from pmo.lembretes_enviados l where l.acao_id = x.acao_id and l.dia = hoje and l.resultado = 'enviado')
     order by x.acao_id, x.ordem
  ),
  marcos as (
    select 'marco_critico'::text as regra, null::uuid as acao_id, m.id as item_id, null::uuid as pessoa_id,
           coalesce(p.slack_canal, pmo.canal_central()) as destino,
           array_remove(array[p.dono_id], null) || coalesce((select array_agg(ps.id) from pmo.pessoas ps where ps.papel = 'gestor' and ps.ativo), '{}') as mencionar,
           'Marco crítico chegando'::text as titulo,
           format('%s · %s em %s (%s dias).', p.nome, m.nome, to_char(m.data, 'DD/MM'), m.data - hoje) as texto
      from pmo.v_marcos m join pmo.projetos p on p.id = m.projeto_id
     where m.critico and m.data in (hoje + 14, hoje + 7) and m.status not in ('concluido', 'cancelado')
       and 'marco_critico' in (select chave from ativas)
       and not exists (select 1 from pmo.lembretes_enviados l where l.regra = 'marco_critico' and l.item_id = m.id and l.dia = hoje and l.resultado = 'enviado')
  ),
  mencoes as (
    select 'mencao'::text as regra, null::uuid as acao_id, c.id as item_id, alvo as pessoa_id, 'dm'::text as destino, '{}'::uuid[] as mencionar,
           'Você foi mencionado'::text as titulo,
           format('%s comentou em %s · %s: %s', coalesce(au.apelido, 'Alguém'), p.nome, a.titulo, left(c.texto, 400)) as texto, a.id as acao_ref
      from pmo.comentarios c cross join lateral unnest(c.mencoes) alvo
      join pmo.acoes a on a.id = c.acao_id join pmo.projetos p on p.id = a.projeto_id
      left join pmo.pessoas au on au.id = c.pessoa_id
     where c.criado_em > now() - interval '2 days' and alvo is distinct from c.pessoa_id
       and 'mencao' in (select chave from ativas)
       and not exists (select 1 from pmo.lembretes_enviados l where l.regra = 'mencao' and l.item_id = c.id and l.pessoa_id = alvo and l.resultado = 'enviado')
  )
  -- link: caminho dentro do app do PMO (rota por hash)
  select u.regra, u.acao_id, u.item_id, u.pessoa_id, u.destino, u.mencionar, u.titulo, u.texto, '#/acao/' || u.acao_id from uma_por_acao u
  union all
  select mc.*, '#/linha' from marcos mc
  union all
  select mn.regra, mn.acao_id, mn.item_id, mn.pessoa_id, mn.destino, mn.mencionar, mn.titulo, mn.texto, '#/acao/' || mn.acao_ref from mencoes mn;
end $$;

-- Resumo do dia: por pessoa, só quando há algo vencendo em 3 dias ou atrasado. Vazio antes da hora da regra.
create function pmo.resumo_dia() returns table (pessoa_id uuid, itens jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  hoje date := app.hoje();
  r pmo.regras_lembrete;
begin
  if not app.e_servidor() then
    raise exception 'Só o servidor.' using errcode = '42501';
  end if;
  select * into r from pmo.regras_lembrete where chave = 'resumo_dia';
  if r.chave is null or not r.ativa or extract(isodow from hoje) > 5
     or (now() at time zone 'America/Sao_Paulo')::time < coalesce(r.hora, '09:00') then
    return;
  end if;
  return query
  select resp, jsonb_agg(jsonb_build_object('titulo', a.titulo, 'projeto', p.nome, 'prazo', a.prazo, 'atrasada', a.prazo < hoje, 'travada', a.travada)
                         order by a.prazo, a.prioridade)
    from (select a.*, coalesce(a.responsavel_id, ar.responsavel_id, pmo.pessoa_padrao()) as resp
            from pmo.acoes a left join pmo.areas ar on ar.id = a.area_id) a
    join pmo.projetos p on p.id = a.projeto_id
   where a.status not in ('concluido', 'cancelado') and p.status not in ('concluido', 'cancelado')
     and a.prazo <= hoje + 3
     and exists (select 1 from pmo.pessoas ps where ps.id = resp and ps.ativo)
     and not exists (select 1 from pmo.lembretes_enviados l where l.regra = 'resumo_dia' and l.pessoa_id = resp and l.dia = hoje and l.resultado = 'enviado')
   group by resp;
end $$;

-- Resumo da semana (segunda, na hora da regra), para o canal central, mencionando quem recebe.
create function pmo.resumo_semana() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  hoje date := app.hoje();
  r pmo.regras_lembrete;
begin
  if not app.e_servidor() then
    raise exception 'Só o servidor.' using errcode = '42501';
  end if;
  select * into r from pmo.regras_lembrete where chave = 'resumo_semana';
  if r.chave is null or not r.ativa or extract(isodow from hoje) <> 1
     or (now() at time zone 'America/Sao_Paulo')::time < coalesce(r.hora, '09:00')
     or exists (select 1 from pmo.lembretes_enviados l where l.regra = 'resumo_semana' and l.dia = hoje and l.resultado = 'enviado') then
    return null;
  end if;
  return jsonb_build_object(
    'dia', to_char(hoje, 'DD/MM'),
    'canal', pmo.canal_central(),
    'mencionar', (select coalesce(jsonb_agg(ps.id), '[]') from pmo.pessoas ps where ps.recebe_resumo_semana and ps.ativo),
    'concluidas', (select count(*) from pmo.acoes a where a.concluida_em >= now() - interval '7 days'),
    'atrasadas', (select coalesce(jsonb_agg(jsonb_build_object('projeto', x.nome, 'n', x.n) order by x.n desc), '[]') from (
                   select p.nome, count(*) n from pmo.acoes a join pmo.projetos p on p.id = a.projeto_id
                    where a.status not in ('concluido', 'cancelado') and a.prazo < hoje group by p.nome) x),
    'travadas', (select coalesce(jsonb_agg(jsonb_build_object('projeto', p.nome, 'titulo', a.titulo, 'motivo', a.motivo_travamento)), '[]')
                   from pmo.acoes a join pmo.projetos p on p.id = a.projeto_id where a.travada and a.status not in ('concluido', 'cancelado')),
    'semana', (select count(*) from pmo.acoes a where a.status not in ('concluido', 'cancelado') and a.prazo between hoje and hoje + 6),
    'marcos', (select coalesce(jsonb_agg(jsonb_build_object('projeto', p.nome, 'nome', m.nome, 'data', m.data, 'critico', m.critico) order by m.data), '[]')
                 from pmo.v_marcos m join pmo.projetos p on p.id = m.projeto_id where m.data between hoje and hoje + 14),
    'inbox', (select count(*) from pmo.sugestoes s join pmo.reunioes re on re.meeting_id = s.meeting_id
               where s.status = 'pendente' and re.destino = 'pmo')
  );
end $$;

-- ---------- inbox: o que a função pmo-inbox usa ----------
-- 1) Classifica as reuniões novas (desde inbox_desde) e grava o destino. Só o servidor.
create function pmo.classificar_novas() returns table (meeting_id uuid, destino pmo.destino_reuniao)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  m record;
  c record;
begin
  if not app.e_servidor() then
    raise exception 'Só o servidor.' using errcode = '42501';
  end if;
  for m in
    select mt.id from public.meetings mt
     where mt.data >= (select valor::date from pmo.config where chave = 'inbox_desde')
       and (mt.processada_em is not null or mt.resumo is not null)
       and not exists (select 1 from pmo.reunioes r where r.meeting_id = mt.id)
     order by mt.data
  loop
    select * into c from pmo.classificar_reuniao(m.id);
    insert into pmo.reunioes (meeting_id, destino, motivo, duvida) values (m.id, c.destino, c.motivo, c.duvida)
    on conflict do nothing;
    meeting_id := m.id;
    destino := c.destino;
    return next;
  end loop;
end $$;

-- 2) Reuniões do PMO que ainda não viraram sugestões, com o que o comercial já extraiu delas. Só o servidor.
create function pmo.reunioes_para_ler(p_limite int default 5) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x ->> 'data'), '[]') from (
    select jsonb_build_object(
             'id', m.id, 'titulo', m.titulo, 'data', m.data, 'resumo', m.resumo, 'decisoes', m.decisoes,
             'tasks_sugeridas', m.tasks_sugeridas, 'notas_doc_id', m.notas_doc_id, 'conexao_id', m.conexao_id,
             'organizador', coalesce(ps.apelido, op.nome, m.organizador_email::text), 'convidados', m.convidados,
             'motivo', r.motivo, 'duvida', r.duvida) as x
      from pmo.reunioes r join public.meetings m on m.id = r.meeting_id
      left join public.profiles op on op.id = m.organizador_id
      left join pmo.pessoas ps on ps.profile_id = m.organizador_id
     where r.destino = 'pmo' and r.processada_em is null and app.e_servidor()
     order by m.data
     limit p_limite
  ) t
$$;

-- 3) Grava as sugestões que a IA leu da reunião. Ids que não existem viram nulo; prazo inválido também. Só o servidor.
create function pmo.gravar_sugestoes(p_meeting uuid, p_sugestoes jsonb, p_aviso text default null, p_erro text default null) returns int
language plpgsql security definer set search_path = '' as $$
declare
  s jsonb;
  n int := 0;
  v_prazo date;
begin
  if not app.e_servidor() then
    raise exception 'Só o servidor.' using errcode = '42501';
  end if;
  if p_erro is not null then
    update pmo.reunioes set erro = p_erro where meeting_id = p_meeting;
    return 0;
  end if;
  for s in select * from jsonb_array_elements(coalesce(p_sugestoes, '[]')) loop
    continue when nullif(trim(s ->> 'titulo'), '') is null;
    begin
      v_prazo := nullif(s ->> 'prazo', '')::date;
    exception when others then
      v_prazo := null;
    end;
    insert into pmo.sugestoes (meeting_id, destino, titulo, descricao, trecho, projeto_id, area_id, responsavel_id, company_id, prazo, prazo_conferir, nota, ordem)
    values (
      p_meeting,
      case when s ->> 'destino' = 'comercial' then 'comercial' else 'pmo' end::pmo.destino_reuniao,
      left(trim(s ->> 'titulo'), 200), nullif(trim(s ->> 'descricao'), ''), nullif(trim(s ->> 'trecho'), ''),
      (select id from pmo.projetos where id::text = s ->> 'projeto_id'),
      (select id from pmo.areas where id::text = s ->> 'area_id'),
      (select id from pmo.pessoas where id::text = s ->> 'responsavel_id'),
      (select id from public.companies where id::text = s ->> 'company_id'),
      v_prazo, coalesce((s ->> 'prazo_conferir')::boolean, false), nullif(trim(s ->> 'nota'), ''), n + 1);
    n := n + 1;
  end loop;
  update pmo.reunioes set processada_em = now(), erro = null, aviso = p_aviso where meeting_id = p_meeting;
  return n;
end $$;

-- Ler de novo a reunião: tira as sugestões ainda pendentes e devolve para a fila da IA.
create function pmo.reprocessar_reuniao(p_meeting uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (pmo.e_gestor() or pmo.pode_aprovar_reuniao(p_meeting)) then
    raise exception 'Só quem organizou a reunião, o Phi ou a Rafa pedem nova leitura.' using errcode = '42501';
  end if;
  delete from pmo.sugestoes where meeting_id = p_meeting and status = 'pendente';
  update pmo.reunioes set processada_em = null, erro = null, destino = 'pmo' where meeting_id = p_meeting;
end $$;

-- Tela do inbox: reunião com título, data e organizador vindos do comercial (quem só usa o PMO não lê meetings).
create view pmo.v_reunioes as
select r.meeting_id, m.titulo, m.data, coalesce(ps.apelido, op.nome, m.organizador_email::text) as organizador,
       ps.id as organizador_pessoa_id, m.resumo, m.notas_url, r.destino, r.motivo, r.duvida, r.aviso, r.processada_em, r.erro,
       pmo.pode_aprovar_reuniao(m.id) as posso_decidir,
       (select count(*)::int from pmo.sugestoes s where s.meeting_id = m.id and s.status = 'pendente') as pendentes,
       (select count(*)::int from pmo.sugestoes s where s.meeting_id = m.id) as total
  from pmo.reunioes r join public.meetings m on m.id = r.meeting_id
  left join public.profiles op on op.id = m.organizador_id
  left join pmo.pessoas ps on ps.profile_id = m.organizador_id
 where pmo.tem_acesso();
grant select on pmo.v_reunioes to authenticated, service_role;

create view pmo.v_empresas as
select c.id, c.nome_fantasia as nome from public.companies c where pmo.tem_acesso();
grant select on pmo.v_empresas to authenticated, service_role;

revoke execute on all functions in schema pmo from public;
grant execute on all functions in schema pmo to authenticated, service_role;
