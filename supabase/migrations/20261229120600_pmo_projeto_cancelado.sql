-- PMO: projeto cancelado sai também de Minha semana, dos marcos críticos e do resumo da semana.
-- As ações e os marcos ficam guardados e voltam se o projeto for reativado.

create or replace function pmo.minha_semana(p_pessoa uuid default null)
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
   where p.status <> 'cancelado'
     and (m.prazo <= hoje + 7 or m.n_destrava > 0 or (m.prazo is null and m.status = 'em_andamento'))
  union all
  select 'comercial', t.id, t.titulo, coalesce(c.nome_fantasia, 'Sistema comercial'), null::uuid, t.prazo, t.status::text, null::int, false,
         case when t.prazo < hoje then 'atrasada' else 'semana' end, 0
    from public.tasks t left join public.companies c on c.id = t.company_id
   where alvo.profile_id is not null and t.responsavel_id = alvo.profile_id and t.status = 'aberta'
     and t.prazo is not null and t.prazo <= hoje + 7
  order by 6 nulls last, 8 nulls last;
end $$;

create or replace function pmo.lembretes_pendentes()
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
       and p.status not in ('concluido', 'cancelado')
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

create or replace function pmo.resumo_semana() returns jsonb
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
                    where a.status not in ('concluido', 'cancelado') and p.status <> 'cancelado' and a.prazo < hoje group by p.nome) x),
    'travadas', (select coalesce(jsonb_agg(jsonb_build_object('projeto', p.nome, 'titulo', a.titulo, 'motivo', a.motivo_travamento)), '[]')
                   from pmo.acoes a join pmo.projetos p on p.id = a.projeto_id where a.travada and a.status not in ('concluido', 'cancelado') and p.status <> 'cancelado'),
    'semana', (select count(*) from pmo.acoes a join pmo.projetos p on p.id = a.projeto_id
                where a.status not in ('concluido', 'cancelado') and p.status <> 'cancelado' and a.prazo between hoje and hoje + 6),
    'marcos', (select coalesce(jsonb_agg(jsonb_build_object('projeto', p.nome, 'nome', m.nome, 'data', m.data, 'critico', m.critico) order by m.data), '[]')
                 from pmo.v_marcos m join pmo.projetos p on p.id = m.projeto_id where m.data between hoje and hoje + 14 and m.status <> 'cancelado' and p.status <> 'cancelado'),
    'inbox', (select count(*) from pmo.sugestoes s join pmo.reunioes re on re.meeting_id = s.meeting_id
               where s.status = 'pendente' and re.destino = 'pmo')
  );
end $$;
