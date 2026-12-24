-- PMO: itens do evento (camisetas, troféus, brindes, alimentação, estrutura, comunicação visual).
-- Cada item fica definido, a definir ou não terá, e pode virar ação do projeto.

create table pmo.itens_evento (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references pmo.projetos (id) on delete cascade,
  categoria text not null check (categoria in ('camisetas', 'trofeus', 'kit', 'brindes', 'alimentacao', 'ativacoes', 'estrutura', 'percurso', 'comunicacao', 'outros')),
  nome text not null check (length(trim(nome)) > 0),
  quantidade int check (quantidade >= 0),
  situacao text not null default 'a_definir' check (situacao in ('definido', 'a_definir', 'nao_tera')),
  responsavel_id uuid references pmo.pessoas (id) on delete set null,
  observacao text,
  acao_id uuid references pmo.acoes (id) on delete set null,
  ordem int not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table pmo.itens_evento is 'O que cada evento terá, por categoria: definido, a definir ou não terá.';
comment on column pmo.itens_evento.acao_id is 'Ação criada a partir do item (pmo.item_vira_acao).';
create index itens_evento_projeto on pmo.itens_evento (projeto_id);
create index itens_evento_responsavel on pmo.itens_evento (responsavel_id);
create index itens_evento_acao on pmo.itens_evento (acao_id);

create trigger tocar_atualizado_em before update on pmo.itens_evento for each row execute function pmo.tocar_atualizado_em();
create trigger historico after insert or update or delete on pmo.itens_evento for each row execute function pmo.registrar_atividade();

-- Todo mundo do PMO lê. Edita quem pode criar ação no projeto: gestor, dono ou quem participa dele.
alter table pmo.itens_evento enable row level security;
create policy ler on pmo.itens_evento for select to authenticated using (pmo.tem_acesso());
create policy incluir on pmo.itens_evento for insert to authenticated with check (pmo.pode_criar_acao(projeto_id, null));
create policy alterar on pmo.itens_evento for update to authenticated using (pmo.pode_criar_acao(projeto_id, null)) with check (pmo.pode_criar_acao(projeto_id, null));
create policy excluir on pmo.itens_evento for delete to authenticated using (pmo.pode_criar_acao(projeto_id, null));
grant select, insert, update, delete on pmo.itens_evento to authenticated;
grant all on pmo.itens_evento to service_role;

-- Cria a ação do item no Backlog, com P3 e sem prazo, e liga as duas. Se já houver ação viva, devolve a mesma.
-- Roda com a permissão de quem chama: valem as políticas de itens_evento e acoes.
create function pmo.item_vira_acao(p_item uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  i pmo.itens_evento;
  v_id uuid;
begin
  select * into i from pmo.itens_evento where id = p_item for update;
  if i.id is null then
    raise exception 'Item não encontrado ou sem permissão.' using errcode = '42501';
  end if;
  select id into v_id from pmo.acoes where id = i.acao_id and status <> 'cancelado';
  if v_id is not null then
    return v_id;
  end if;
  if i.situacao = 'nao_tera' then
    raise exception 'Este evento não terá esse item.' using errcode = 'P0001';
  end if;
  insert into pmo.acoes (projeto_id, area_id, titulo, descricao, responsavel_id)
  values (i.projeto_id,
          (select a.id from pmo.areas a where a.nome = case when i.categoria = 'comunicacao' then 'Comunicação' else 'Produção' end),
          case when i.situacao = 'a_definir' then 'Definir: ' else 'Providenciar: ' end || i.nome || coalesce(' (' || i.quantidade || ')', ''),
          i.observacao,
          coalesce(i.responsavel_id, (select p.dono_id from pmo.projetos p where p.id = i.projeto_id)))
  returning id into v_id;
  update pmo.itens_evento set acao_id = v_id where id = i.id;
  return v_id;
end $$;
revoke execute on function pmo.item_vira_acao(uuid) from public;
grant execute on function pmo.item_vira_acao(uuid) to authenticated, service_role;
