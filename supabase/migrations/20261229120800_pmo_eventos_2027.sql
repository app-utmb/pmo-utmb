-- PMO: planejamento de eventos 2027 da Fernanda (planilha de 15/12/2026), com os ajustes combinados com o Phi.
-- "?" na planilha entra como a definir, "N" como não terá e o que não tem marca como definido. Pode rodar mais de uma vez.

insert into pmo.projetos (codigo, nome, tipo, modelo, status, quando_texto, local, dono_id, descricao, ordem)
select 'tcp', 'Training Camp Paraty', 'evento', 'ativacao', 'proposta', 'junho, data a definir', 'Paraty', (select id from pmo.pessoas where apelido = 'Fernanda'),
       'Ativar Paraty como destino, com parceiros de alimentação e hospedagem. Trekking em trilha, jantar e passeio de barco. Parceria com a Paraty Tours.',
       (select max(ordem) + 1 from pmo.projetos)
 where not exists (select 1 from pmo.projetos where codigo = 'tcp');
update pmo.projetos set descricao = '10 participantes. ' || descricao where codigo = 'tcp' and descricao not like '10 participantes%';

-- Voturuna passa a se chamar Training Camp; 13/03 segue como proposta
update pmo.projetos set nome = 'Training Camp Voturuna', descricao = coalesce(descricao, 'Treino noturno para 50 participantes. Antes chamado Experience Day.')
 where codigo = 'exp' and nome = 'Experience Day Voturuna';
update pmo.marcos set nome = 'Training Camp Voturuna'
 where nome = 'Experience Day Voturuna' and projeto_id = (select id from pmo.projetos where codigo = 'exp');
update pmo.acoes set titulo = replace(titulo, 'Experience Day', 'Training Camp')
 where titulo in ('Lista de locais para o Experience Day', 'Orçamento do Experience Day') and projeto_id = (select id from pmo.projetos where codigo = 'exp');

update pmo.projetos set descricao = 'Brunch para 20 a 30 participantes, para vender patrocínio de 2028. Local: espaço com estrutura para catering.'
 where codigo = 'ud' and descricao is null;

-- Ouro Preto: prova em 15 e 16/05, com 14/05 para chegada e retirada de kit
update pmo.projetos set descricao = descricao || ' 60 a 80 participantes: atletas locais (Biagioni e Roger), creators, embaixadores, caiçaras e 21 atletas dos 5 anos. Prova sem a marca UTMB. Teste de percurso em 3 distâncias, a confirmar.'
 where codigo = 'top' and descricao not like '%60 a 80 participantes%';
insert into pmo.marcos (projeto_id, nome, tipo, data, status, responsavel_id)
select p.id, 'Chegada e retirada de kit em Ouro Preto', 'evento', '2027-05-14', 'confirmado', p.dono_id from pmo.projetos p
 where p.codigo = 'top' and not exists (select 1 from pmo.marcos m where m.projeto_id = p.id and m.nome = 'Chegada e retirada de kit em Ouro Preto');

-- Próximos passos da planilha
insert into pmo.acoes (projeto_id, area_id, titulo, descricao, responsavel_id, ordem)
select p.id, ar.id, v.titulo, 'Do planejamento de eventos 2027 da Fernanda (15/12/2026). Prazo a definir.', f.id, v.o
  from (values
    ('exp', 'Produção', 'Fechar data', 101), ('exp', 'Produção', 'Fazer VT', 102), ('exp', 'Produção', 'Iniciar lista de convidados', 103),
    ('exp', 'Produção', 'Chamar parceiros de alimentação e brindes', 104), ('exp', 'Marketing', 'Definir KV', 105), ('exp', 'Produção', 'Produzir itens do kit atleta', 106),
    ('top', 'Produção', 'Fazer VT', 101), ('top', 'Produção', 'Definir percursos', 102), ('top', 'Produção', 'Definir regulamento', 103), ('top', 'Produção', 'Iniciar lista de convidados', 104),
    ('top', 'Produção', 'Achar parceiros locais', 105), ('top', 'Marketing', 'Definir KV', 106), ('top', 'Produção', 'Produzir itens do kit atleta', 107), ('top', 'Financeiro', 'Fazer orçamento inicial', 108)
  ) v (cod, area, titulo, o)
  join pmo.projetos p on p.codigo = v.cod join pmo.areas ar on ar.nome = v.area join pmo.pessoas f on f.apelido = 'Fernanda'
 where not exists (select 1 from pmo.acoes a where a.projeto_id = p.id and a.titulo = v.titulo);

-- Itens por evento
insert into pmo.itens_evento (projeto_id, categoria, nome, quantidade, situacao, observacao, ordem)
select p.id, v.categoria, v.nome, v.qtd, v.situacao, v.obs, v.o
  from (values
    -- Training Camp Voturuna
    ('exp', 1, 'camisetas', 'Camiseta de atletas', 50, 'definido', null),
    ('exp', 2, 'camisetas', 'Camiseta de staff', null, 'nao_tera', null),
    ('exp', 3, 'camisetas', 'Camiseta kids', null, 'nao_tera', null),
    ('exp', 4, 'kit', 'Pulseira', null, 'a_definir', null),
    ('exp', 5, 'brindes', 'Lanterna de cabeça (NTK)', null, 'definido', null),
    ('exp', 6, 'alimentacao', 'Liquidz, Mombora e Bananinha Paraibuna', null, 'definido', 'Parceiros antigos.'),
    ('exp', 7, 'alimentacao', 'Livup ou outro fornecedor de comida pronta', null, 'a_definir', 'Parceiro novo.'),
    ('exp', 8, 'ativacoes', 'Workshop de bastões de caminhada', null, 'a_definir', 'Falta definir quem conduz.'),
    ('exp', 9, 'ativacoes', 'Palestra de melhores práticas à noite', null, 'a_definir', 'Falta definir quem conduz.'),
    ('exp', 10, 'estrutura', 'Backdrop', null, 'definido', null),
    ('exp', 11, 'estrutura', 'Apresentação', null, 'definido', null),
    ('exp', 12, 'estrutura', 'Estrutura audiovisual', null, 'a_definir', 'Checar com Voturuna.'),
    ('exp', 13, 'estrutura', 'Apoio para alimentação (cooler, galões)', null, 'a_definir', 'Checar com Voturuna.'),
    ('exp', 14, 'estrutura', 'Windbanner ou placas de percurso', null, 'a_definir', null),
    ('exp', 15, 'percurso', 'Placas de percurso', null, 'a_definir', null),
    ('exp', 16, 'comunicacao', 'KV Training Camp', null, 'definido', null),
    ('exp', 17, 'comunicacao', 'Camiseta', null, 'definido', null),
    ('exp', 18, 'comunicacao', 'Convite', null, 'definido', null),
    ('exp', 19, 'comunicacao', 'Google Forms de inscrição', null, 'definido', null),
    ('exp', 20, 'comunicacao', 'Backdrop', null, 'definido', null),
    ('exp', 21, 'comunicacao', 'Apresentação', null, 'definido', null),
    ('exp', 22, 'comunicacao', 'Windflags', null, 'a_definir', null),
    -- Evento teste Ouro Preto
    ('top', 1, 'camisetas', 'Camiseta de atletas', 80, 'definido', null),
    ('top', 2, 'camisetas', 'Camiseta de staff', 30, 'definido', null),
    ('top', 3, 'camisetas', 'Camiseta kids', null, 'nao_tera', null),
    ('top', 4, 'trofeus', 'Troféu', null, 'a_definir', 'Item local em pedra-sabão. Definir o regulamento para fechar a quantidade.'),
    ('top', 5, 'trofeus', 'Medalha finisher', 80, 'definido', null),
    ('top', 6, 'kit', 'Sacochila', null, 'nao_tera', null),
    ('top', 7, 'kit', 'Pulseira', null, 'nao_tera', null),
    ('top', 8, 'alimentacao', 'Kit atleta', null, 'definido', 'Parceiros já existentes: Liquidz, Mombora, Bananinha Paraibuna etc.'),
    ('top', 9, 'alimentacao', 'Pontos de controle (PCs)', null, 'definido', 'Hidratação, itens básicos e itens típicos (queijo, doce de leite).'),
    ('top', 10, 'alimentacao', 'Pós-prova', null, 'definido', 'Hidratação e itens dos PCs.'),
    ('top', 11, 'alimentacao', 'Comida quente no pós-prova', null, 'a_definir', null),
    ('top', 12, 'estrutura', 'Pórtico de largada e chegada', null, 'definido', null),
    ('top', 13, 'estrutura', 'Retirada de kit', null, 'definido', null),
    ('top', 14, 'estrutura', 'Palco (briefings e premiação)', null, 'definido', null),
    ('top', 15, 'estrutura', 'Dispersão', null, 'definido', null),
    ('top', 16, 'estrutura', 'Tendas dos PCs', null, 'definido', null),
    ('top', 17, 'estrutura', 'Som', null, 'definido', null),
    ('top', 18, 'estrutura', 'Capa de gradil', null, 'a_definir', null),
    ('top', 19, 'percurso', 'Rádio', null, 'definido', null),
    ('top', 20, 'percurso', 'Cronometragem', null, 'definido', null),
    ('top', 21, 'percurso', 'Equipe médica', null, 'definido', null),
    ('top', 22, 'percurso', 'Placas', null, 'definido', null),
    ('top', 23, 'percurso', 'Tendas', null, 'definido', null),
    ('top', 24, 'percurso', 'Apoio para alimentação (cooler, galões, tendas)', null, 'definido', null),
    ('top', 25, 'comunicacao', 'KV Gold Trail Run', null, 'definido', null),
    ('top', 26, 'comunicacao', 'Camiseta', null, 'definido', null),
    ('top', 27, 'comunicacao', 'Google Forms de inscrição ou site', null, 'definido', null),
    ('top', 28, 'comunicacao', 'Itens da estrutura de produção', null, 'definido', null),
    ('top', 29, 'comunicacao', 'Apresentação', null, 'definido', null),
    ('top', 30, 'comunicacao', 'Windflags', null, 'a_definir', null),
    ('top', 31, 'outros', 'Liberação Parquetur', null, 'definido', null),
    -- UTMB Day
    ('ud', 1, 'camisetas', 'Camiseta de atletas', null, 'nao_tera', null),
    ('ud', 2, 'camisetas', 'Camiseta de staff', null, 'nao_tera', null),
    ('ud', 3, 'camisetas', 'Camiseta kids', null, 'nao_tera', null),
    ('ud', 4, 'kit', 'Pulseira', null, 'a_definir', null),
    ('ud', 5, 'brindes', 'Mochila', null, 'a_definir', null),
    ('ud', 6, 'alimentacao', 'Catering', 30, 'definido', 'Para 30 pessoas.'),
    ('ud', 7, 'estrutura', 'Backdrop', null, 'definido', null),
    ('ud', 8, 'estrutura', 'Apresentação audiovisual', null, 'definido', null),
    ('ud', 9, 'comunicacao', 'KV do UTMB Day', null, 'a_definir', 'A planilha cita o KV Gold Trail Run, que é de Ouro Preto. Confirmar com a Fernanda.'),
    ('ud', 10, 'comunicacao', 'Google Forms de inscrição ou site', null, 'definido', null),
    ('ud', 11, 'comunicacao', 'Itens da estrutura de produção', null, 'definido', null),
    ('ud', 12, 'comunicacao', 'Apresentação', null, 'definido', null),
    ('ud', 13, 'comunicacao', 'Windflags', null, 'a_definir', null),
    -- Training Camp Paraty
    ('tcp', 1, 'camisetas', 'Camiseta de atletas', 14, 'definido', 'São 10 participantes: contamos 4 a mais para a equipe. Confirmar com a Fernanda.'),
    ('tcp', 2, 'camisetas', 'Camiseta de staff', null, 'nao_tera', null),
    ('tcp', 3, 'camisetas', 'Camiseta kids', null, 'nao_tera', null),
    ('tcp', 4, 'trofeus', 'Troféu', null, 'a_definir', 'A planilha cita pedra-sabão, que parece vir de Ouro Preto. Confirmar com a Fernanda.'),
    ('tcp', 5, 'trofeus', 'Medalha finisher', null, 'a_definir', 'Confirmar com a Fernanda se terá.'),
    ('tcp', 6, 'kit', 'Sacochila', null, 'nao_tera', null),
    ('tcp', 7, 'kit', 'Pulseira', null, 'a_definir', null),
    ('tcp', 8, 'brindes', 'Kit para o quarto', null, 'definido', 'Ativar parceiros locais.'),
    ('tcp', 9, 'alimentacao', 'Liquidz, Mombora e Bananinha Paraibuna', null, 'definido', 'Parceiros antigos.'),
    ('tcp', 10, 'alimentacao', 'Livup ou outro fornecedor de comida pronta', null, 'a_definir', 'Parceiro novo.'),
    ('tcp', 11, 'ativacoes', 'Trekking em trilha', null, 'definido', null),
    ('tcp', 12, 'ativacoes', 'Jantar', null, 'definido', null),
    ('tcp', 13, 'ativacoes', 'Passeio de barco', null, 'definido', null),
    ('tcp', 14, 'estrutura', 'Windbanner', null, 'definido', null),
    ('tcp', 15, 'comunicacao', 'Camiseta', null, 'definido', null),
    ('tcp', 16, 'comunicacao', 'Windflags', null, 'a_definir', null),
    ('tcp', 17, 'outros', 'Parceria com a Paraty Tours', null, 'definido', null)
  ) v (cod, o, categoria, nome, qtd, situacao, obs)
  join pmo.projetos p on p.codigo = v.cod
 where not exists (select 1 from pmo.itens_evento i where i.projeto_id = p.id);
