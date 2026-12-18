-- PMO: carga inicial. Pessoas, áreas, calendário macro de 2027 (projetos e marcos), templates, regras de lembrete
-- e as primeiras ações do rebranding, dos 5 anos e de Chamonix. Decisões de 18/12/2026 (DECISOES.md).
-- E-mails e logins vêm do comercial (allowed_emails e profiles), sem nada fixo aqui.

-- ---------- pessoas ----------
insert into pmo.pessoas (nome, apelido, email, papel, aprova_todas_sugestoes, recebe_resumo_semana, ordem)
values
  ('Philipp Hoffrichter', 'Phi', (select email from public.allowed_emails where nome = 'Phi' limit 1), 'gestor', true, true, 1),
  ('Rafael Miranda', 'Rafa', (select email from public.allowed_emails where nome = 'Rafael' limit 1), 'gestor', false, true, 2),
  ('Fernanda', 'Fernanda', (select email from public.allowed_emails where nome = 'Fernanda' limit 1), 'equipe', false, false, 3),
  ('Ana Carolina Alcântara', 'Ana', (select email from public.allowed_emails where nome = 'Ana' limit 1), 'financeiro', false, false, 4),
  ('Giovana', 'Giovana', null, 'equipe', false, false, 5),
  ('Gestor de tráfego', 'Gestor de tráfego', null, null, false, false, 6);

update pmo.pessoas ps set profile_id = p.id
  from public.profiles p
 where lower(p.email::text) = lower(ps.email::text) and ps.profile_id is null;

-- ---------- áreas ----------
insert into pmo.areas (nome, cobre, responsavel_id, apoio_ids, ordem)
select a.nome, a.cobre, (select id from pmo.pessoas where apelido = a.resp),
       coalesce((select array_agg(id) from pmo.pessoas where apelido = any (a.apoio)), '{}'), a.ordem
  from (values
    ('Marketing', 'Marca, campanhas, mídia paga e embaixadores', 'Phi', array['Gestor de tráfego'], 1),
    ('Comunicação', 'Redes, e-mail, imprensa e conteúdo', 'Phi', array['Giovana'], 2),
    ('Comercial', 'Patrocinadores, expositores, parceiros e UTMB Day', 'Rafa', array['Phi'], 3),
    ('Produção', 'Percurso, montagem, fornecedores e evento teste', 'Fernanda', array[]::text[], 4),
    ('Financeiro', 'Orçamento, notas, pagamentos e reembolsos', 'Ana', array[]::text[], 5),
    ('Logística', 'Passagens, hotel e transporte da equipe', 'Rafa', array[]::text[], 6),
    ('Gestão', 'Decisões, UTMB França e quem vai em cada viagem', 'Rafa', array['Phi'], 7)
  ) as a (nome, cobre, resp, apoio, ordem);

-- ---------- projetos do ano ----------
insert into pmo.projetos (codigo, nome, tipo, modelo, edition_id, event_id, inicio, fim, quando_texto, local, status, dono_id, slack_canal, data_ancora, descricao, ordem)
select p.codigo, p.nome, p.tipo::pmo.tipo_item, p.modelo::pmo.modelo_projeto,
       (select id from public.editions where ano = 2027),
       (select e.id from public.events e join public.editions ed on ed.id = e.edition_id where ed.ano = 2027 and e.nome = p.evento),
       p.inicio::date, p.fim::date, p.quando, p.local, p.status::pmo.status_projeto,
       (select id from pmo.pessoas where apelido = p.dono), p.canal, p.ancora::date, p.descricao, p.ordem
  from (values
    ('reb', 'Rebranding e 5 anos', 'evento', 'lancamento', null, '2027-01-04', '2027-02-28', '04/01 a 28/02, evento no fim de janeiro', 'Paraty', 'confirmado', 'Phi', null, '2027-01-26',
     'Rebranding da Paraty by UTMB e o evento de 5 anos da UTMB no Brasil em Paraty, onde entram a nova marca e o documentário caiçara.', 1),
    ('rec', 'Reconhecimento Ouro Preto', 'viagem', 'reconhecimento', 'Ouro Preto', '2027-01-18', '2027-01-29', 'janeiro ou fevereiro (18 a 29/01 ou 22/02 a 05/03), fora do Carnaval', 'Ouro Preto', 'proposta', 'Rafa', null, null, null, 2),
    ('exp', 'Experience Day Voturuna', 'evento', 'ativacao', 'Voturuna', '2027-03-13', '2027-03-13', 'sábado 13 ou 20/03', 'Voturuna', 'proposta', 'Fernanda', 'experience-day-votu', null, null, 3),
    ('juj', 'Viagem Jujuy', 'viagem', 'viagem_utmb', null, '2027-03-30', '2027-04-05', null, 'Jujuy, Argentina', 'confirmado', 'Rafa', null, '2027-03-30', 'Jujuy by UTMB, 31/03 a 04/04.', 4),
    ('com', 'Comercial 2027', 'meta', null, null, '2027-01-01', '2027-08-31', 'metas da edição', null, 'confirmado', 'Rafa', null, null, 'Metas da edição 2027: contratos até abril e parcelas até agosto, com as datas do comercial.', 5),
    ('top', 'Evento teste Ouro Preto', 'evento', 'evento_teste', 'Ouro Preto', '2027-05-12', '2027-05-16', null, 'Ouro Preto', 'confirmado', 'Fernanda', null, '2027-05-15', 'Evento teste em 15 e 16/05, com conteúdo para o dossiê.', 6),
    ('ud', 'UTMB Day São Paulo', 'evento', 'ativacao', null, '2027-06-15', '2027-06-19', 'junho, data a definir', 'São Paulo', 'proposta', 'Rafa', 'programa-utmb-day', null, null, 7),
    ('lop', 'Lançamento Ouro Preto 2028', 'entrega', 'lancamento', null, '2027-03-01', '2027-09-26', 'março a setembro', null, 'confirmado', 'Phi', null, '2027-08-25',
     'Submissão à UTMB França até junho, material pronto até 20/07, lançamento em Chamonix e inscrições abrindo em Paraty.', 8),
    ('qui', 'Viagem Quito', 'viagem', 'viagem_utmb', null, '2027-07-22', '2027-08-02', null, 'Quito, Equador', 'confirmado', 'Rafa', null, '2027-07-22', 'Quito Trail Ecuador by UTMB, 30/07 a 01/08.', 9),
    ('cha', 'Viagem Chamonix', 'viagem', 'viagem_utmb', null, '2027-08-14', '2027-08-29', null, 'Chamonix, França', 'confirmado', 'Rafa', 'programa-chamonix', '2027-08-14', 'HOKA UTMB Mont Blanc, 22 a 28/08, com o lançamento de Ouro Preto.', 10),
    ('pty', 'Paraty by UTMB 2027', 'evento', 'prova_propria', 'Paraty', '2027-03-01', '2027-09-26', 'produção até 26/09', 'Paraty', 'confirmado', 'Fernanda', null, '2027-09-23', 'Prova de 23 a 26/09.', 11),
    ('bar', 'Viagem Bariloche', 'viagem', 'viagem_utmb', null, '2027-11-18', '2027-11-22', 'novembro, a confirmar', 'Bariloche, Argentina', 'a_confirmar', 'Rafa', null, null, 'Bariloche Patagonia by UTMB.', 12)
  ) as p (codigo, nome, tipo, modelo, evento, inicio, fim, quando, local, status, dono, canal, ancora, descricao, ordem);

-- ---------- marcos e calendário ----------
insert into pmo.marcos (projeto_id, nome, tipo, data, data_fim, data_texto, event_id, edition_meta, status, critico, no_calendario, responsavel_id, observacao, ordem)
select (select id from pmo.projetos where codigo = m.proj), m.nome, m.tipo::pmo.tipo_item, m.data::date, m.data_fim::date, m.texto,
       case when m.evento then (select p.event_id from pmo.projetos p where p.codigo = m.proj) end,
       m.meta, m.status::pmo.status_projeto, m.critico, m.cal, (select id from pmo.pessoas where apelido = m.resp), m.obs, m.ordem
  from (values
    ('reb', 'Logo final aprovado', 'entrega', '2027-01-08', null, null, false, null, 'confirmado', true, false, 'Phi', 'Depende da aprovação da UTMB França.', 1),
    ('reb', 'Materiais atualizados com a nova marca', 'entrega', '2027-01-15', null, null, false, null, 'confirmado', false, false, 'Phi', null, 2),
    ('reb', '5 anos da UTMB no Brasil', 'evento', '2027-01-29', null, 'fim de janeiro, em Paraty', false, null, 'proposta', true, true, 'Phi', 'Lança o rebranding e o documentário caiçara.', 3),
    ('reb', 'Sustentação do rebranding', 'entrega', '2027-01-27', '2027-02-28', '27/01 a 28/02', false, null, 'proposta', false, true, 'Phi', null, 4),
    ('rec', 'Reconhecimento em Ouro Preto', 'viagem', '2027-01-18', '2027-01-29', '18 a 29/01 ou 22/02 a 05/03', false, null, 'proposta', false, true, 'Rafa', 'Fora do Carnaval (6 a 9/02).', 1),
    ('exp', 'Experience Day Voturuna', 'evento', '2027-03-13', null, 'sábado 13 ou 20/03', false, null, 'proposta', true, true, 'Fernanda', null, 1),
    ('juj', 'Jujuy by UTMB', 'viagem', '2027-03-31', '2027-04-04', null, false, null, 'confirmado', false, true, 'Rafa', null, 1),
    ('com', 'Contratos de 2027 assinados', 'meta', null, null, 'até abril', false, 'contratos', 'confirmado', true, true, 'Rafa', '100% dos contratos assinados. Data da meta da edição no comercial.', 1),
    ('com', 'Parcelas recebidas', 'meta', null, null, 'até agosto', false, 'parcelas', 'confirmado', true, true, 'Rafa', '100% das parcelas recebidas. Data da meta da edição no comercial.', 2),
    ('top', 'Evento teste em Ouro Preto', 'evento', '2027-05-15', '2027-05-16', null, false, null, 'confirmado', true, true, 'Fernanda', null, 1),
    ('ud', 'UTMB Day em São Paulo', 'evento', '2027-06-15', null, 'junho, data a definir', false, null, 'proposta', true, true, 'Rafa', null, 1),
    ('lop', 'Briefing do branding de Ouro Preto', 'entrega', '2027-03-01', '2027-04-30', 'março e abril', false, null, 'proposta', false, true, 'Phi', null, 1),
    ('lop', 'Submissão à UTMB França', 'entrega', '2027-06-30', null, 'até junho', false, null, 'a_confirmar', true, true, 'Phi', null, 2),
    ('lop', 'Material de Ouro Preto pronto', 'entrega', '2027-07-20', null, 'até 20/07', false, null, 'proposta', true, true, 'Phi', null, 3),
    ('lop', 'Lançamento de Ouro Preto', 'evento', '2027-08-25', null, 'em Chamonix', false, null, 'confirmado', true, true, 'Phi', null, 4),
    ('lop', 'Inscrições de Ouro Preto 2028', 'entrega', '2027-09-23', null, 'abrem em Paraty', false, null, 'proposta', false, true, 'Phi', null, 5),
    ('qui', 'Quito Trail Ecuador by UTMB', 'viagem', '2027-07-30', '2027-08-01', null, false, null, 'confirmado', false, true, 'Rafa', null, 1),
    ('cha', 'HOKA UTMB Mont Blanc', 'viagem', '2027-08-22', '2027-08-28', 'Chamonix', false, null, 'confirmado', false, true, 'Rafa', null, 1),
    ('pty', 'Paraty by UTMB 2027', 'evento', null, null, null, true, null, 'confirmado', true, true, 'Fernanda', 'Datas do evento no comercial.', 1),
    ('pty', 'Inscrições de Paraty 2028', 'entrega', '2027-10-25', null, 'fim de outubro', false, null, 'proposta', false, true, 'Phi', null, 2),
    ('bar', 'Bariloche Patagonia by UTMB', 'viagem', '2027-11-18', '2027-11-22', 'data a confirmar', false, null, 'a_confirmar', false, true, 'Rafa', null, 1)
  ) as m (proj, nome, tipo, data, data_fim, texto, evento, meta, status, critico, cal, resp, obs, ordem);

-- ---------- templates ----------
insert into pmo.templates (modelo, nome, ancora, descricao) values
  ('viagem_utmb', 'Viagem a prova UTMB', 'data de ida', 'Logística, marca e agenda com parceiros.'),
  ('lancamento', 'Lançamento de comunicação', 'dia do lançamento', 'Fases do lançamento por canal.'),
  ('reconhecimento', 'Reconhecimento', 'data de ida', 'Viagem curta e relatório.'),
  ('ativacao', 'Evento de ativação ou institucional', 'dia do evento', 'Local, convidados, parceiros e conteúdo.'),
  ('evento_teste', 'Evento teste', 'dia do evento', 'Produção enxuta, licenças e conteúdo para o dossiê.'),
  ('prova_propria', 'Prova própria', 'primeiro dia da prova', 'Base inicial por área. Ajustar com o checklist que a Fernanda já usa na produção de Paraty.');

insert into pmo.template_itens (template_id, titulo, area_id, responsavel_id, responsavel_texto, dias_ancora, duracao_dias, prioridade, ordem)
select (select id from pmo.templates where modelo = i.modelo::pmo.modelo_projeto), i.titulo, (select id from pmo.areas where nome = i.area),
       (select id from pmo.pessoas where apelido = i.resp), i.resp_texto, i.dias, i.duracao, 3, i.ordem
  from (values
    -- Viagem a prova UTMB (âncora: data de ida)
    ('viagem_utmb', 'Decidir quem vai e o orçamento', 'Gestão', 'Rafa', null, -60, 7, 1),
    ('viagem_utmb', 'Comprar passagens', 'Logística', 'Rafa', null, -45, 7, 2),
    ('viagem_utmb', 'Reservar hospedagem', 'Logística', 'Rafa', null, -45, 7, 3),
    ('viagem_utmb', 'Credenciais e agenda com a organização da prova', 'Gestão', 'Rafa', null, -30, 10, 4),
    ('viagem_utmb', 'Seguro viagem', 'Financeiro', 'Ana', null, -30, 5, 5),
    ('viagem_utmb', 'Camisetas e material de marca', 'Comunicação', 'Giovana', null, -21, 14, 6),
    ('viagem_utmb', 'Agenda de reuniões com parceiros e patrocinadores', 'Comercial', 'Rafa', null, -21, 14, 7),
    ('viagem_utmb', 'Pauta de conteúdo e equipamento', 'Comunicação', 'Phi', null, -14, 7, 8),
    ('viagem_utmb', 'Câmbio, chip ou roaming, documentos', 'Logística', null, 'cada viajante', -7, 5, 9),
    ('viagem_utmb', 'Prestação de contas e reembolsos', 'Financeiro', 'Ana', null, 7, 5, 10),
    -- Lançamento de comunicação (âncora: dia do lançamento)
    ('lancamento', 'Briefing do lançamento', 'Comunicação', 'Phi', null, -30, 5, 1),
    ('lancamento', 'Peças aprovadas', 'Comunicação', 'Phi', null, -14, 10, 2),
    ('lancamento', 'Aviso aos parceiros', 'Comercial', 'Rafa', null, -10, 3, 3),
    ('lancamento', 'Teaser no ar', 'Comunicação', 'Giovana', null, -7, 3, 4),
    ('lancamento', 'Dia do lançamento', 'Comunicação', 'Phi', null, 0, 1, 5),
    ('lancamento', 'Campanha de sustentação', 'Marketing', 'Phi', null, 30, 30, 6),
    ('lancamento', 'Relatório de resultado', 'Marketing', 'Phi', null, 35, 5, 7),
    -- Reconhecimento (âncora: data de ida)
    ('reconhecimento', 'Decidir quem vai e a janela da visita', 'Gestão', 'Rafa', null, -30, 7, 1),
    ('reconhecimento', 'Orçamento do reconhecimento', 'Financeiro', 'Ana', null, -21, 5, 2),
    ('reconhecimento', 'Passagens, hospedagem e transporte', 'Logística', 'Rafa', null, -21, 7, 3),
    ('reconhecimento', 'Roteiro do reconhecimento', 'Produção', 'Fernanda', null, -14, 7, 4),
    ('reconhecimento', 'Relatório do reconhecimento', 'Produção', 'Fernanda', null, 7, 5, 5),
    ('reconhecimento', 'Prestação de contas e reembolsos', 'Financeiro', 'Ana', null, 7, 5, 6),
    -- Evento de ativação ou institucional (âncora: dia do evento)
    ('ativacao', 'Definir data e local', 'Gestão', 'Rafa', null, -60, 10, 1),
    ('ativacao', 'Orçamento do evento', 'Financeiro', 'Ana', null, -50, 7, 2),
    ('ativacao', 'Contratar local e fornecedores', 'Produção', 'Fernanda', null, -45, 14, 3),
    ('ativacao', 'Convite a parceiros e patrocinadores', 'Comercial', 'Rafa', null, -30, 10, 4),
    ('ativacao', 'Lista de convidados', 'Comercial', 'Rafa', null, -30, 10, 5),
    ('ativacao', 'Divulgação do evento', 'Comunicação', 'Phi', null, -21, 14, 6),
    ('ativacao', 'Pauta de conteúdo e equipe de audiovisual', 'Comunicação', 'Phi', null, -14, 7, 7),
    ('ativacao', 'Montagem', 'Produção', 'Fernanda', null, -1, 2, 8),
    ('ativacao', 'Prestação de contas', 'Financeiro', 'Ana', null, 7, 5, 9),
    -- Evento teste (âncora: dia do evento)
    ('evento_teste', 'Percurso definido', 'Produção', 'Fernanda', null, -90, 21, 1),
    ('evento_teste', 'Orçamento do evento teste', 'Financeiro', 'Ana', null, -75, 7, 2),
    ('evento_teste', 'Licenças e autorizações', 'Produção', 'Fernanda', null, -60, 30, 3),
    ('evento_teste', 'Fornecedores contratados', 'Produção', 'Fernanda', null, -45, 14, 4),
    ('evento_teste', 'Staff e voluntários', 'Produção', 'Fernanda', null, -30, 14, 5),
    ('evento_teste', 'Comunicação local', 'Comunicação', 'Phi', null, -21, 14, 6),
    ('evento_teste', 'Captação de conteúdo para o dossiê', 'Comunicação', 'Phi', null, -7, 7, 7),
    ('evento_teste', 'Prestação de contas', 'Financeiro', 'Ana', null, 14, 5, 8),
    ('evento_teste', 'Relatório e dossiê para a UTMB França', 'Gestão', 'Rafa', null, 21, 10, 9),
    -- Prova própria (âncora: primeiro dia da prova)
    ('prova_propria', 'Orçamento da edição', 'Financeiro', 'Ana', null, -180, 14, 1),
    ('prova_propria', 'Percurso e licenças', 'Produção', 'Fernanda', null, -150, 45, 2),
    ('prova_propria', 'Plano de comunicação da edição', 'Comunicação', 'Phi', null, -150, 14, 3),
    ('prova_propria', 'Layout da Expo', 'Produção', 'Fernanda', null, -120, 30, 4),
    ('prova_propria', 'Fornecedores principais contratados', 'Produção', 'Fernanda', null, -90, 30, 5),
    ('prova_propria', 'Hospedagem e transporte da equipe', 'Logística', 'Rafa', null, -60, 14, 6),
    ('prova_propria', 'Entregas dos patrocinadores alinhadas', 'Comercial', 'Rafa', null, -45, 21, 7),
    ('prova_propria', 'Staff e voluntários', 'Produção', 'Fernanda', null, -45, 30, 8),
    ('prova_propria', 'Kit do atleta', 'Produção', 'Fernanda', null, -30, 21, 9),
    ('prova_propria', 'Pauta de conteúdo e equipe de audiovisual', 'Comunicação', 'Phi', null, -21, 14, 10),
    ('prova_propria', 'Montagem', 'Produção', 'Fernanda', null, -3, 3, 11),
    ('prova_propria', 'Desmontagem', 'Produção', 'Fernanda', null, 4, 2, 12),
    ('prova_propria', 'Prestação de contas e pagamentos', 'Financeiro', 'Ana', null, 14, 14, 13),
    ('prova_propria', 'Relatório da edição', 'Gestão', 'Rafa', null, 30, 10, 14)
  ) as i (modelo, titulo, area, resp, resp_texto, dias, duracao, ordem);

-- Dependências óbvias dos templates
update pmo.template_itens t set depende_de_item_id = d.id
  from pmo.template_itens d join pmo.templates tp on tp.id = d.template_id
 where t.template_id = d.template_id
   and ((tp.modelo = 'viagem_utmb' and t.titulo in ('Comprar passagens', 'Reservar hospedagem', 'Seguro viagem') and d.titulo = 'Decidir quem vai e o orçamento')
     or (tp.modelo = 'lancamento' and t.titulo in ('Peças aprovadas') and d.titulo = 'Briefing do lançamento')
     or (tp.modelo = 'lancamento' and t.titulo in ('Teaser no ar', 'Aviso aos parceiros') and d.titulo = 'Peças aprovadas')
     or (tp.modelo = 'reconhecimento' and t.titulo = 'Passagens, hospedagem e transporte' and d.titulo = 'Decidir quem vai e a janela da visita')
     or (tp.modelo = 'ativacao' and t.titulo = 'Contratar local e fornecedores' and d.titulo = 'Definir data e local')
     or (tp.modelo = 'evento_teste' and t.titulo = 'Licenças e autorizações' and d.titulo = 'Percurso definido'));

-- ---------- regras de lembrete ----------
insert into pmo.regras_lembrete (chave, nome, para, quando, destino, hora, ordem) values
  ('resumo_dia', 'Resumo do dia', 'Cada pessoa', 'Dias úteis, só se houver algo vencendo em 3 dias ou atrasado', 'Mensagem direta', '09:00', 1),
  ('prazo_chegando', 'Prazo chegando', 'Responsável', '3 dias antes e no dia', 'Mensagem direta', null, 2),
  ('acao_atrasada', 'Ação atrasada', 'Responsável', 'No dia útil seguinte e depois a cada 2 dias úteis, até 3 vezes', 'Mensagem direta', null, 3),
  ('atraso_persistente', 'Atraso persistente', 'Dono do projeto', 'Depois do terceiro aviso', 'Mensagem direta', null, 4),
  ('acao_travada', 'Ação travada', 'Dono do projeto', 'Na hora em que é marcada como travada', 'Canal do projeto', null, 5),
  ('marco_critico', 'Marco crítico chegando', 'Dono do projeto, Phi e Rafa', '14 e 7 dias antes', 'Canal do projeto', null, 6),
  ('resumo_semana', 'Resumo da semana', 'Phi e Rafa', 'Segunda-feira', '#planejamento-2027', '09:00', 7),
  ('acao_aprovada', 'Ação nova do inbox', 'Canal central', 'Quando uma sugestão de reunião vira ação', '#planejamento-2027', null, 8),
  ('mencao', 'Menção em comentário', 'Pessoa mencionada', 'Na hora', 'Mensagem direta', null, 9);

-- ---------- primeiras ações (rebranding e 5 anos, reconhecimento, Experience Day, UTMB Day, Jujuy, Chamonix) ----------
-- Toda ação nasce no Backlog. A prioridade vem do protótipo revisado; a do logo já está em andamento e travada.
insert into pmo.acoes (projeto_id, area_id, titulo, descricao, responsavel_id, inicio, prazo, prioridade, origem)
select (select id from pmo.projetos where codigo = a.proj), (select id from pmo.areas where nome = a.area), a.titulo, a.descricao,
       (select id from pmo.pessoas where apelido = a.resp), a.inicio::date, a.prazo::date, a.prio, 'manual'
  from (values
    ('reb', 'Comunicação', 'Logo final aprovado', null, 'Phi', '2027-01-04', '2027-01-08', 1),
    ('reb', 'Comunicação', 'Destaques do Instagram com a nova marca', null, 'Giovana', '2027-01-04', '2027-01-08', 1),
    ('reb', 'Comunicação', 'Página no utmb.world com a nova marca', 'Pedido à UTMB França.', 'Phi', '2027-01-04', '2027-01-08', 2),
    ('reb', 'Comunicação', 'Modelos de e-mail com o novo logo', null, 'Giovana', '2027-01-06', '2027-01-11', 2),
    ('reb', 'Comercial', 'Aviso do rebranding aos patrocinadores', null, 'Rafa', '2027-01-11', '2027-01-15', 1),
    ('reb', 'Comunicação', 'Peças do teaser', null, 'Giovana', '2027-01-08', '2027-01-13', 1),
    ('reb', 'Comunicação', 'Site e páginas do Njuko com a nova marca', null, 'Phi', '2027-01-06', '2027-01-13', 2),
    ('reb', 'Financeiro', 'Contratar a agência do rebranding', null, 'Ana', '2027-01-02', '2027-01-04', 1),
    ('reb', 'Comunicação', 'Briefing do teaser', null, 'Phi', '2027-01-04', '2027-01-05', 2),
    ('reb', 'Produção', 'Roteiro do evento de 5 anos em Paraty', null, 'Fernanda', '2027-01-11', '2027-01-20', 1),
    ('reb', 'Comunicação', 'Exibição do documentário caiçara no evento', null, 'Phi', '2027-01-12', '2027-01-22', 2),
    ('reb', 'Comunicação', 'Teaser no ar', null, 'Giovana', '2027-01-18', '2027-01-22', 1),
    ('reb', 'Marketing', 'Campanha de sustentação com a nova marca', null, 'Phi', '2027-01-27', '2027-02-28', 3),
    ('rec', 'Gestão', 'Fechar a janela do reconhecimento em Ouro Preto', 'Fora do Carnaval (6 a 9/02).', 'Rafa', '2027-01-05', '2027-01-12', 1),
    ('rec', 'Financeiro', 'Orçamento do reconhecimento', null, 'Ana', '2027-01-08', '2027-01-12', 2),
    ('rec', 'Produção', 'Roteiro do reconhecimento em Ouro Preto', null, 'Fernanda', '2027-01-11', '2027-01-14', 2),
    ('exp', 'Produção', 'Lista de locais para o Experience Day', null, 'Fernanda', '2027-01-11', '2027-01-15', 2),
    ('exp', 'Financeiro', 'Orçamento do Experience Day', null, 'Ana', '2027-01-25', '2027-02-05', 3),
    ('ud', 'Gestão', 'Definir a data do UTMB Day', null, 'Rafa', '2027-01-11', '2027-01-15', 2),
    ('juj', 'Gestão', 'Decidir quem vai a Jujuy', null, 'Rafa', '2027-01-15', '2027-01-30', 2),
    ('cha', 'Gestão', 'Decidir quem vai a Chamonix e o orçamento', null, 'Rafa', '2027-06-01', '2027-06-15', 1),
    ('cha', 'Logística', 'Comprar passagens', null, 'Rafa', '2027-06-16', '2027-06-30', 2),
    ('cha', 'Logística', 'Reservar hospedagem em Chamonix', null, 'Rafa', '2027-06-16', '2027-06-30', 2),
    ('cha', 'Comunicação', 'Material do lançamento de Ouro Preto', null, 'Phi', '2027-06-01', '2027-07-20', 1),
    ('cha', 'Gestão', 'Credenciais e agenda com a organização', null, 'Rafa', '2027-07-01', '2027-07-15', 2),
    ('cha', 'Financeiro', 'Seguro viagem', null, 'Ana', '2027-07-01', '2027-07-15', 2),
    ('cha', 'Comunicação', 'Camisetas e material de marca', null, 'Giovana', '2027-07-01', '2027-07-24', 2),
    ('cha', 'Comercial', 'Agenda com parceiros e patrocinadores', null, 'Rafa', '2027-07-01', '2027-07-24', 2),
    ('cha', 'Comunicação', 'Pauta de conteúdo e equipamento', null, 'Phi', '2027-07-20', '2027-07-31', 3),
    ('cha', 'Logística', 'Câmbio, roaming e documentos', 'Responsável: cada viajante.', null, '2027-08-01', '2027-08-07', 3),
    ('cha', 'Financeiro', 'Prestação de contas e reembolsos', null, 'Ana', '2027-08-30', '2027-09-05', 3)
  ) as a (proj, area, titulo, descricao, resp, inicio, prazo, prio);

update pmo.acoes set status = 'em_andamento', travada = true, motivo_travamento = 'Aguarda resposta da UTMB França sobre os dois ajustes.'
 where titulo = 'Logo final aprovado';

insert into pmo.comentarios (acao_id, pessoa_id, texto, criado_em)
select a.id, (select id from pmo.pessoas where apelido = 'Phi'), 'Ajustes enviados à UTMB França. Aguardando o retorno da Coralie.', '2026-12-18 15:00-03'
  from pmo.acoes a where a.titulo = 'Logo final aprovado';

insert into pmo.dependencias (acao_id, depende_de_id)
select a.id, d.id from pmo.acoes a, pmo.acoes d
 where (a.titulo, d.titulo) in (
   ('Destaques do Instagram com a nova marca', 'Logo final aprovado'),
   ('Página no utmb.world com a nova marca', 'Logo final aprovado'),
   ('Modelos de e-mail com o novo logo', 'Logo final aprovado'),
   ('Site e páginas do Njuko com a nova marca', 'Logo final aprovado'),
   ('Teaser no ar', 'Peças do teaser'),
   ('Peças do teaser', 'Briefing do teaser'),
   ('Comprar passagens', 'Decidir quem vai a Chamonix e o orçamento'),
   ('Reservar hospedagem em Chamonix', 'Decidir quem vai a Chamonix e o orçamento'),
   ('Roteiro do reconhecimento em Ouro Preto', 'Fechar a janela do reconhecimento em Ouro Preto'));

-- Quem vai: a decidir em cada viagem. O dono entra como participante para criar ações no projeto.
insert into pmo.participantes (projeto_id, pessoa_id, funcao)
select p.id, p.dono_id, 'Dono do projeto' from pmo.projetos p where p.dono_id is not null;
