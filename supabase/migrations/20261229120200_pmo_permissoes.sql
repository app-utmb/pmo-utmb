-- PMO: quem entra e o que cada um edita (RLS).
-- Acesso ao PMO = perfil ativo no comercial + pessoa do PMO com papel. Giovana entra com o perfil
-- 'planejamento', que não passa em app.e_equipe(): não vê contratos, parcelas nem CPF.

-- ---------- quem sou eu ----------
create function pmo.eu() returns pmo.pessoas language sql stable security definer set search_path = '' as $$
  select ps.* from pmo.pessoas ps join public.profiles p on p.id = ps.profile_id
   where ps.profile_id = (select auth.uid()) and ps.ativo and p.ativo and ps.papel is not null
$$;

create function pmo.eu_id() returns uuid language sql stable security definer set search_path = '' as $$
  select (pmo.eu()).id
$$;

create function pmo.tem_acesso() returns boolean language sql stable security definer set search_path = '' as $$
  select (pmo.eu()).id is not null or app.e_servidor()
$$;

create function pmo.e_gestor() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((pmo.eu()).papel = 'gestor', false) or app.e_servidor()
$$;

-- Liga a pessoa do PMO ao login no primeiro acesso (pelo e-mail) e devolve quem entrou.
-- Chamada pelo app ao abrir. Não mexe no comercial.
create function pmo.entrar() returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  p public.profiles;
  eu pmo.pessoas;
begin
  select * into p from public.profiles where id = uid;
  if p.id is null or not p.ativo then
    return jsonb_build_object('acesso', false, 'motivo', 'Seu login ainda não foi liberado. Peça ao Phi ou à Rafa.');
  end if;
  update pmo.pessoas set profile_id = p.id
   where profile_id is null and lower(email::text) = lower(p.email::text)
     and not exists (select 1 from pmo.pessoas x where x.profile_id = p.id);
  select * into eu from pmo.pessoas where profile_id = p.id;
  if eu.id is null or eu.papel is null or not eu.ativo then
    return jsonb_build_object('acesso', false, 'motivo', 'Você ainda não tem acesso ao Planejamento. Peça ao Phi ou à Rafa.');
  end if;
  return jsonb_build_object('acesso', true, 'pessoa', to_jsonb(eu), 've_comercial', app.e_equipe());
end $$;

-- ---------- regras de edição ----------
create function pmo.e_dono_projeto(p_projeto uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from pmo.projetos where id = p_projeto and dono_id = pmo.eu_id())
$$;

create function pmo.participa_projeto(p_projeto uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select pmo.e_dono_projeto(p_projeto)
      or exists (select 1 from pmo.participantes where projeto_id = p_projeto and pessoa_id = pmo.eu_id())
      or exists (select 1 from pmo.acoes a where a.projeto_id = p_projeto
                  and (a.responsavel_id = pmo.eu_id() or pmo.eu_id() = any (a.apoio_ids)))
      or exists (select 1 from pmo.areas ar where ar.responsavel_id = pmo.eu_id()
                  and exists (select 1 from pmo.acoes a where a.projeto_id = p_projeto and a.area_id = ar.id))
$$;

create function pmo.area_financeiro(p_area uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from pmo.areas where id = p_area and nome = 'Financeiro')
$$;

-- Edita a ação: gestor, dono do projeto, responsável, apoio, responsável da área, e o financeiro nas ações de Financeiro.
create function pmo.pode_editar_acao(a pmo.acoes) returns boolean language sql stable security definer set search_path = '' as $$
  select pmo.e_gestor()
      or (pmo.tem_acesso() and (
           pmo.e_dono_projeto(a.projeto_id)
        or a.responsavel_id = pmo.eu_id()
        or pmo.eu_id() = any (a.apoio_ids)
        or exists (select 1 from pmo.areas ar where ar.id = a.area_id and ar.responsavel_id = pmo.eu_id())
        or ((pmo.eu()).papel = 'financeiro' and pmo.area_financeiro(a.area_id))
      ))
$$;

create function pmo.pode_criar_acao(p_projeto uuid, p_area uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select pmo.e_gestor()
      or (pmo.tem_acesso() and (pmo.participa_projeto(p_projeto) or ((pmo.eu()).papel = 'financeiro' and pmo.area_financeiro(p_area))))
$$;

create function pmo.pode_editar_acao_id(p_acao uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select pmo.pode_editar_acao(a) from pmo.acoes a where a.id = p_acao), false)
$$;

-- ---------- RLS ----------
do $$
declare t text;
begin
  foreach t in array array['pessoas', 'areas', 'projetos', 'marcos', 'acoes', 'dependencias', 'participantes', 'comentarios', 'anexos',
                           'templates', 'template_itens', 'regras_lembrete', 'lembretes_enviados', 'reunioes', 'regras_destino', 'sugestoes'] loop
    execute format('alter table pmo.%I enable row level security', t);
    execute format('create policy ler on pmo.%I for select to authenticated using (pmo.tem_acesso())', t);
    execute format('grant select on pmo.%I to authenticated', t);
    execute format('grant all on pmo.%I to service_role', t);
  end loop;
end $$;
-- v_marcos: só para quem tem acesso ao PMO (a view lê events e editions com o dono)
create or replace view pmo.v_marcos as
select m.id, m.projeto_id, m.nome, m.tipo,
       coalesce(case m.edition_meta when 'contratos' then ed.meta_contratos_ate when 'parcelas' then ed.meta_parcelas_ate end, ev.data_inicio, m.data) as data,
       case when m.edition_meta is null then coalesce(ev.data_fim, m.data_fim) end as data_fim,
       m.data_texto, m.event_id, m.edition_meta, m.status, m.critico, m.no_calendario, m.responsavel_id, m.observacao, m.ordem,
       (m.event_id is not null or m.edition_meta is not null) as data_do_comercial
  from pmo.marcos m
  join pmo.projetos p on p.id = m.projeto_id
  left join public.events ev on ev.id = m.event_id
  left join public.editions ed on ed.id = coalesce(p.edition_id, ev.edition_id)
 where pmo.tem_acesso();
grant select on pmo.v_marcos to authenticated, service_role;
grant usage on all sequences in schema pmo to authenticated, service_role;

-- Cadastros: só gestor (Phi e Rafa)
do $$
declare t text;
begin
  foreach t in array array['pessoas', 'areas', 'templates', 'template_itens', 'regras_lembrete', 'regras_destino'] loop
    execute format('create policy gestor_inclui on pmo.%I for insert to authenticated with check (pmo.e_gestor())', t);
    execute format('create policy gestor_altera on pmo.%I for update to authenticated using (pmo.e_gestor()) with check (pmo.e_gestor())', t);
    execute format('create policy gestor_exclui on pmo.%I for delete to authenticated using (pmo.e_gestor())', t);
    execute format('grant insert, update, delete on pmo.%I to authenticated', t);
  end loop;
end $$;

-- Projetos: gestor cria e exclui; o dono edita o próprio
create policy incluir on pmo.projetos for insert to authenticated with check (pmo.e_gestor());
create policy alterar on pmo.projetos for update to authenticated using (pmo.e_gestor() or dono_id = pmo.eu_id()) with check (pmo.e_gestor() or dono_id = pmo.eu_id());
create policy excluir on pmo.projetos for delete to authenticated using (pmo.e_gestor());
grant insert, update, delete on pmo.projetos to authenticated;

-- Marcos: gestor ou dono do projeto
create policy incluir on pmo.marcos for insert to authenticated with check (pmo.e_gestor() or pmo.e_dono_projeto(projeto_id));
create policy alterar on pmo.marcos for update to authenticated using (pmo.e_gestor() or pmo.e_dono_projeto(projeto_id)) with check (pmo.e_gestor() or pmo.e_dono_projeto(projeto_id));
create policy excluir on pmo.marcos for delete to authenticated using (pmo.e_gestor() or pmo.e_dono_projeto(projeto_id));
grant insert, update, delete on pmo.marcos to authenticated;

-- Ações
create policy incluir on pmo.acoes for insert to authenticated with check (pmo.pode_criar_acao(projeto_id, area_id));
create policy alterar on pmo.acoes for update to authenticated using (pmo.pode_editar_acao(acoes)) with check (pmo.tem_acesso());
create policy excluir on pmo.acoes for delete to authenticated using (pmo.e_gestor() or pmo.e_dono_projeto(projeto_id));
grant insert, update, delete on pmo.acoes to authenticated;

create policy incluir on pmo.dependencias for insert to authenticated with check (pmo.pode_editar_acao_id(acao_id));
create policy excluir on pmo.dependencias for delete to authenticated using (pmo.pode_editar_acao_id(acao_id));
grant insert, delete on pmo.dependencias to authenticated;

-- Participantes e custos de viagem: gestor, dono do projeto e financeiro
create policy incluir on pmo.participantes for insert to authenticated
  with check (pmo.e_gestor() or pmo.e_dono_projeto(projeto_id) or (pmo.eu()).papel = 'financeiro');
create policy alterar on pmo.participantes for update to authenticated
  using (pmo.e_gestor() or pmo.e_dono_projeto(projeto_id) or (pmo.eu()).papel = 'financeiro') with check (pmo.tem_acesso());
create policy excluir on pmo.participantes for delete to authenticated using (pmo.e_gestor() or pmo.e_dono_projeto(projeto_id));
grant insert, update, delete on pmo.participantes to authenticated;

-- Comentários: quem tem acesso comenta; apaga o próprio
create policy incluir on pmo.comentarios for insert to authenticated with check (pmo.tem_acesso() and pessoa_id = pmo.eu_id());
create policy excluir on pmo.comentarios for delete to authenticated using (pessoa_id = pmo.eu_id() or pmo.e_gestor());
grant insert, delete on pmo.comentarios to authenticated;

-- Anexos: quem tem acesso anexa; apaga o próprio ou o gestor
create policy incluir on pmo.anexos for insert to authenticated with check (pmo.tem_acesso() and enviado_por = pmo.eu_id());
create policy excluir on pmo.anexos for delete to authenticated using (enviado_por = pmo.eu_id() or pmo.e_gestor());
grant insert, delete on pmo.anexos to authenticated;

-- Reuniões e sugestões: só por funções (pmo.decidir_sugestao, pmo.mudar_destino_reuniao)

-- ---------- Storage: anexos das ações ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('pmo-anexos', 'pmo-anexos', false, 26214400)
on conflict (id) do nothing;

create policy "pmo le anexos" on storage.objects for select to authenticated
  using (bucket_id = 'pmo-anexos' and pmo.tem_acesso());
create policy "pmo envia anexos" on storage.objects for insert to authenticated
  with check (bucket_id = 'pmo-anexos' and pmo.tem_acesso());
create policy "pmo apaga anexos" on storage.objects for delete to authenticated
  using (bucket_id = 'pmo-anexos' and (pmo.e_gestor() or exists (
    select 1 from pmo.anexos x where x.caminho = name and x.enviado_por = pmo.eu_id())));

-- Funções: só para quem está logado (as do servidor checam app.e_servidor())
revoke execute on all functions in schema pmo from public;
grant execute on all functions in schema pmo to authenticated, service_role;
