-- PMO: agendamentos (pg_cron), no mesmo padrão do comercial (app.chamar_funcao com a chave do servidor no Vault).
-- Lembretes: a cada 15 minutos das 8h às 18h45 (horário de Brasília = UTC-3), em dias úteis. A função decide
-- o que mandar: avisos de ação, resumo do dia (a partir da hora da regra, 9h) e resumo da semana (segunda, 9h).
-- Inbox: a cada 30 minutos, 10 minutos depois da leitura das reuniões pelo comercial.
select cron.schedule('pmo-lembretes', '*/15 11-21 * * 1-5', $$select app.chamar_funcao('pmo-lembretes', '{"modo": "rodar"}'::jsonb)$$);
select cron.schedule('pmo-inbox', '10,40 * * * *', $$select app.chamar_funcao('pmo-inbox', '{"modo": "processar"}'::jsonb)$$);
