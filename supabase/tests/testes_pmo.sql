-- Testes das migrations do PMO (rodam no Postgres local, sobre stub_comercial.sql).
-- Cada bloco confere uma regra e para tudo com erro se ela falhar.
\set ON_ERROR_STOP 1

-- Carga
do $$ begin
  assert (select count(*) from pmo.projetos) = 13, 'projetos';
  assert (select count(*) from pmo.areas) = 7, 'áreas';
  assert (select count(*) from pmo.pessoas where papel is not null) = 5, 'pessoas com login';
  assert (select count(*) from pmo.pessoas where profile_id is not null) = 3, 'perfis ligados (Phi, Rafa, Ana)';
  assert (select responsavel_id from pmo.areas where nome = 'Comercial') = (select id from pmo.pessoas where apelido = 'Rafa'), 'Comercial com a Rafa';
  assert (select responsavel_id from pmo.areas where nome = 'Logística') = (select id from pmo.pessoas where apelido = 'Rafa'), 'Logística com a Rafa';
  assert not exists (select 1 from pmo.pessoas where nome ilike '%bruno%'), 'Bruno fora';
  assert (select data from pmo.v_marcos where nome = 'Paraty by UTMB 2027') = '2027-09-23', 'data do evento vem do comercial';
  assert (select data from pmo.v_marcos where nome = 'Contratos de 2027 assinados') = '2027-04-30', 'meta da edição';
  assert (select count(*) from pmo.acoes where status = 'backlog') = (select count(*) from pmo.acoes) - 1, 'tudo no backlog menos o logo';
  assert (select count(*) from pmo.template_itens) > 40, 'templates';
end $$;

-- Ação nova nasce no Backlog com P3
do $$
declare v pmo.acoes;
begin
  insert into pmo.acoes (projeto_id, titulo) values ((select id from pmo.projetos where codigo = 'pty'), 'Teste') returning * into v;
  assert v.status = 'backlog' and v.prioridade = 3, 'padrão backlog e P3';
  update pmo.acoes set travada = true, motivo_travamento = 'x' where id = v.id returning * into v;
  assert v.travada_em is not null, 'travada_em';
  update pmo.acoes set status = 'concluido' where id = v.id returning * into v;
  assert v.concluida_em is not null and not v.travada, 'concluir destrava';
  assert exists (select 1 from public.activity_log where entidade = 'pmo.acoes' and entidade_id = v.id), 'histórico';
  delete from pmo.acoes where id = v.id;
end $$;

-- Template: Jujuy (ida 30/03) cria 10 ações com prazos contados da âncora
do $$
declare n int;
begin
  n := pmo.aplicar_template((select id from pmo.projetos where codigo = 'juj'));
  assert n = 10, format('template criou %s', n);
  assert (select prazo from pmo.acoes a join pmo.projetos p on p.id = a.projeto_id where p.codigo = 'juj' and a.titulo = 'Decidir quem vai e o orçamento') = '2027-01-29', 'prazo -60';
  assert pmo.aplicar_template((select id from pmo.projetos where codigo = 'juj')) = 0, 'não repete';
  assert exists (select 1 from pmo.dependencias d join pmo.acoes a on a.id = d.acao_id join pmo.projetos p on p.id = a.projeto_id
                  where p.codigo = 'juj' and a.titulo = 'Comprar passagens'), 'dependência do template';
  n := pmo.mover_acoes_do_template((select id from pmo.projetos where codigo = 'juj'), '2027-04-06');
  assert n = 10, 'moveu as 10';
  assert (select prazo from pmo.acoes a join pmo.projetos p on p.id = a.projeto_id where p.codigo = 'juj' and a.titulo = 'Decidir quem vai e o orçamento') = '2027-02-05', 'moveu 7 dias';
end $$;

-- Classificação das reuniões
do $$ begin
  assert (select destino from pmo.classificar_reuniao((select id from public.meetings where titulo = 'Fasano + UTMB'))) = 'comercial', 'Fasano + UTMB';
  assert (select destino from pmo.classificar_reuniao((select id from public.meetings where titulo = 'Rafa e Phi'))) = 'pmo', 'Rafa e Phi';
  assert (select destino from pmo.classificar_reuniao((select id from public.meetings where titulo = 'Reunião comercial UTMB'))) = 'pmo', 'Reunião comercial UTMB vai para o PMO';
  assert (select duvida from pmo.classificar_reuniao((select id from public.meetings where titulo = 'Reunião comercial UTMB'))), 'com dúvida';
  assert (select destino from pmo.classificar_reuniao((select id from public.meetings where titulo = 'Alinhamento Coros'))) = 'comercial', 'empresa ligada';
end $$;

-- Permissões: Ana (financeiro) e um perfil sem pessoa no PMO
insert into pmo.reunioes (meeting_id, destino, motivo) select id, 'pmo', 'teste' from public.meetings where titulo in ('Rafa e Phi', 'Social Semanal');
insert into pmo.sugestoes (meeting_id, titulo, projeto_id, area_id, trecho)
select m.id, 'Enviar a identidade visual para aprovação na França', (select id from pmo.projetos where codigo = 'reb'), (select id from pmo.areas where nome = 'Comunicação'), 'enviar ainda esta semana'
  from public.meetings m where m.titulo = 'Rafa e Phi';
insert into pmo.sugestoes (meeting_id, titulo, destino, company_id, trecho)
select m.id, 'Avançar a negociação com a Coros', 'comercial', '22222222-2222-2222-2222-222222222222', 'relógios para premiação'
  from public.meetings m where m.titulo = 'Rafa e Phi';

set role authenticated;
select set_config('request.jwt.claim.sub', '26b7014d-b4a2-4dcd-94eb-90cdfc87f421', false); -- Ana
do $$
declare n int;
begin
  assert pmo.tem_acesso(), 'Ana entra';
  assert not pmo.e_gestor(), 'Ana não é gestora';
  select count(*) into n from pmo.acoes;
  assert n > 0, 'Ana vê as ações';
  -- edita ação de Financeiro
  update pmo.acoes set status = 'em_andamento' where titulo = 'Seguro viagem' and projeto_id = (select id from pmo.projetos where codigo = 'cha');
  get diagnostics n = row_count;
  assert n = 1, 'Ana edita ação de Financeiro';
  -- não edita ação de Comunicação de outra pessoa
  update pmo.acoes set status = 'em_andamento' where titulo = 'Teaser no ar';
  get diagnostics n = row_count;
  assert n = 0, 'Ana não edita ação de Comunicação';
  -- não cria projeto
  begin
    insert into pmo.projetos (nome, tipo) values ('x', 'evento');
    assert false, 'Ana criou projeto';
  exception when insufficient_privilege then null;
  end;
  -- não aprova sugestão de reunião que não organizou
  begin
    perform pmo.decidir_sugestao((select id from pmo.sugestoes limit 1), 'aprovar');
    assert false, 'Ana aprovou';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', '2be6e129-8bef-4e16-80c9-06f356374143', false); -- Phi
do $$
declare r jsonb; n int;
begin
  assert pmo.e_gestor(), 'Phi gestor';
  r := pmo.entrar();
  assert (r ->> 'acesso')::boolean, 'Phi entra';
  r := pmo.decidir_sugestao((select id from pmo.sugestoes where destino = 'pmo' limit 1), 'aprovar', '{"prazo": "2027-01-06"}');
  assert (select status from pmo.acoes where id = (r ->> 'acao_id')::uuid) = 'backlog', 'sugestão vira ação no backlog';
  assert (select prioridade from pmo.acoes where id = (r ->> 'acao_id')::uuid) = 3, 'com P3';
  assert (select status from pmo.sugestoes where id = (select id from pmo.sugestoes where destino = 'pmo' limit 1)) = 'editada', 'editada';
  r := pmo.decidir_sugestao((select id from pmo.sugestoes where destino = 'comercial' limit 1), 'aprovar');
  assert exists (select 1 from public.tasks where id = (r ->> 'task_id')::uuid and origem = 'reuniao'), 'vira pendência comercial';
  select count(*) into n from pmo.minha_semana();
  assert n >= 0, 'minha semana roda';
  perform pmo.mudar_destino_reuniao((select id from public.meetings where titulo = 'Social Semanal'), 'comercial');
  assert (select destino from pmo.regras_destino where titulo_normalizado = 'socialsemanal') = 'comercial', 'aprendeu a regra';
  perform pmo.mudar_destino_reuniao((select id from public.meetings where titulo = 'Social Semanal'), 'pmo');
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000aa', false); -- desconhecido
do $$ begin
  assert not pmo.tem_acesso(), 'sem acesso';
  assert (select count(*) from pmo.acoes) = 0, 'não vê ações';
  assert not ((pmo.entrar() ->> 'acesso')::boolean), 'entrar recusa';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- Lembretes (como servidor)
do $$
declare n int;
begin
  select count(*) into n from pmo.lembretes_pendentes();
  assert n >= 1, format('lembretes %s', n);  -- ao menos a ação travada
  assert exists (select 1 from pmo.lembretes_pendentes() where regra = 'acao_travada' and link like '#/acao/%'), 'travada avisa';
  insert into pmo.comentarios (acao_id, pessoa_id, texto, mencoes)
  select a.id, (select id from pmo.pessoas where apelido = 'Phi'), '@Rafa olha isso', array[(select id from pmo.pessoas where apelido = 'Rafa')]
    from pmo.acoes a where a.titulo = 'Logo final aprovado';
  assert (select link from pmo.lembretes_pendentes() where regra = 'mencao')
       = '#/acao/' || (select id from pmo.acoes where titulo = 'Logo final aprovado'), 'menção leva à ação';
  perform * from pmo.resumo_dia();
  perform pmo.resumo_semana();
  assert pmo.dias_uteis_entre('2027-01-08', '2027-01-11') = 1, 'sexta para segunda = 1 dia útil';
end $$;

-- Liberar login da Giovana (só Planejamento)
select set_config('request.jwt.claim.sub', '2be6e129-8bef-4e16-80c9-06f356374143', false);
set role authenticated;
select pmo.liberar_login((select id from pmo.pessoas where apelido = 'Giovana'), 'giovana@byutmb.com.br', 'equipe');
reset role;
do $$ begin
  assert (select perfil from public.allowed_emails where email = 'giovana@byutmb.com.br') = 'planejamento', 'Giovana entra só no Planejamento';
end $$;
-- Dependência não fecha ciclo
do $$
declare a uuid; b uuid; falhou boolean := false;
begin
  insert into pmo.acoes (projeto_id, titulo) values ((select id from pmo.projetos where codigo = 'pty'), 'Ciclo A') returning id into a;
  insert into pmo.acoes (projeto_id, titulo) values ((select id from pmo.projetos where codigo = 'pty'), 'Ciclo B') returning id into b;
  insert into pmo.dependencias values (a, b);
  begin
    insert into pmo.dependencias values (b, a);
  exception when check_violation then falhou := true;
  end;
  assert falhou, 'ciclo barrado';
  delete from pmo.acoes where id in (a, b);
end $$;

-- Inbox: classificar, ler e gravar sugestões (como servidor)
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare n int; j jsonb; m uuid;
begin
  perform * from pmo.classificar_novas();
  assert not exists (select 1 from public.meetings mt where not exists (select 1 from pmo.reunioes r where r.meeting_id = mt.id)), 'todas classificadas';
  j := pmo.reunioes_para_ler(10);
  assert jsonb_array_length(j) >= 1, 'há reunião do PMO para ler';
  m := (select meeting_id from pmo.reunioes r join public.meetings mt on mt.id = r.meeting_id where mt.titulo = 'Social Semanal');
  n := pmo.gravar_sugestoes(m, jsonb_build_array(
    jsonb_build_object('titulo', 'Postar o teaser', 'destino', 'pmo', 'projeto_id', (select id from pmo.projetos where codigo = 'reb'), 'prazo', '2027-01-20', 'area_id', 'lixo'),
    jsonb_build_object('titulo', '', 'destino', 'pmo'),
    jsonb_build_object('titulo', 'Prazo torto', 'prazo', 'amanhã')));
  assert n = 2, format('duas sugestões válidas, veio %s', n);
  assert (select processada_em is not null from pmo.reunioes where meeting_id = m), 'marcada como lida';
  assert (select area_id is null and prazo = '2027-01-20' from pmo.sugestoes where titulo = 'Postar o teaser'), 'id inválido vira nulo';
  assert (select prazo is null from pmo.sugestoes where titulo = 'Prazo torto'), 'prazo inválido vira nulo';
end $$;
select set_config('request.jwt.claim.sub', '84488e6c-caab-4683-8daa-bce35d65dce9', false);
set role authenticated;
do $$ begin
  assert (select count(*) from pmo.v_reunioes) >= 1, 'Rafa vê o inbox';
  perform pmo.reprocessar_reuniao((select meeting_id from pmo.v_reunioes where titulo = 'Social Semanal'));
  assert not exists (select 1 from pmo.sugestoes s join public.meetings m on m.id = s.meeting_id where m.titulo = 'Social Semanal' and s.status = 'pendente'), 'reprocessar limpa';
end $$;
reset role;

-- Projeto cancelado: some de Minha semana e dos lembretes
select set_config('request.jwt.claim.sub', '', false);
do $$
declare pj uuid := (select id from pmo.projetos where codigo = 'pty'); fe uuid := (select id from pmo.pessoas where apelido = 'Fernanda'); a uuid; m uuid;
begin
  insert into pmo.acoes (projeto_id, titulo, responsavel_id, prazo, travada) values (pj, 'Ação do cancelado', fe, app.hoje(), true) returning id into a;
  insert into pmo.marcos (projeto_id, nome, data, critico) values (pj, 'Marco do cancelado', app.hoje() + 7, true) returning id into m;
  assert exists (select 1 from pmo.minha_semana(fe) where id = a), 'aparece antes de cancelar';
  assert exists (select 1 from pmo.lembretes_pendentes() where item_id = m), 'marco avisa antes de cancelar';
  update pmo.projetos set status = 'cancelado' where id = pj;
  assert not exists (select 1 from pmo.minha_semana(fe) where id = a), 'cancelado sai de Minha semana';
  assert not exists (select 1 from pmo.lembretes_pendentes() where item_id in (a, m)), 'cancelado não gera aviso';
  update pmo.projetos set status = 'confirmado' where id = pj;
  delete from pmo.acoes where id = a; delete from pmo.marcos where id = m;
end $$;

-- Itens do evento: carga, permissão e virar ação
do $$
begin
  assert (select count(*) from pmo.itens_evento) = 83, format('83 itens da planilha, veio %s', (select count(*) from pmo.itens_evento));
  assert (select quantidade from pmo.itens_evento i join pmo.projetos p on p.id = i.projeto_id where p.codigo = 'top' and i.nome = 'Camiseta de staff') = 30, 'staff de Ouro Preto';
  assert (select nome from pmo.projetos where codigo = 'exp') = 'Training Camp Voturuna', 'Voturuna renomeado';
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '26b7014d-b4a2-4dcd-94eb-90cdfc87f421', false); -- Ana: não participa do Training Camp Paraty
do $$
declare n int; pj uuid := (select id from pmo.projetos where codigo = 'tcp');
begin
  assert (select count(*) from pmo.itens_evento where projeto_id = pj) = 17, 'Ana lê os itens';
  update pmo.itens_evento set situacao = 'definido' where projeto_id = pj;
  get diagnostics n = row_count;
  assert n = 0, 'Ana não muda item de projeto de que não participa';
  begin
    insert into pmo.itens_evento (projeto_id, categoria, nome) values (pj, 'outros', 'x');
    assert false, 'Ana incluiu item';
  exception when insufficient_privilege then null;
  end;
  begin
    perform pmo.item_vira_acao((select id from pmo.itens_evento where projeto_id = pj and nome = 'Troféu'));
    assert false, 'Ana criou ação pelo item';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000aa', false); -- desconhecido
do $$ begin assert (select count(*) from pmo.itens_evento) = 0, 'sem acesso não vê itens'; end $$;
select set_config('request.jwt.claim.sub', '2be6e129-8bef-4e16-80c9-06f356374143', false); -- Phi
do $$
declare pj uuid := (select id from pmo.projetos where codigo = 'top'); a uuid;
begin
  a := pmo.item_vira_acao((select id from pmo.itens_evento where projeto_id = pj and nome = 'Troféu'));
  assert (select titulo = 'Definir: Troféu' and status = 'backlog' and prioridade = 3 and prazo is null from pmo.acoes where id = a), 'item a definir vira ação';
  assert a = pmo.item_vira_acao((select id from pmo.itens_evento where projeto_id = pj and nome = 'Troféu')), 'não duplica';
  begin
    perform pmo.item_vira_acao((select id from pmo.itens_evento where projeto_id = pj and nome = 'Sacochila'));
    assert false, 'virou ação sem ter o item';
  exception when raise_exception then null;
  end;
  delete from pmo.acoes where id = a;
  assert (select acao_id is null from pmo.itens_evento where projeto_id = pj and nome = 'Troféu'), 'apagar a ação solta o item';
end $$;
reset role;

select 'testes ok';
