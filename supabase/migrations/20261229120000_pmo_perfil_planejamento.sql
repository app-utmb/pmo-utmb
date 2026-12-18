-- PMO: perfil de login só para o Planejamento (ex.: Giovana).
-- Quem entra com este perfil não passa em app.e_equipe(), então não vê nada do comercial
-- (contratos, parcelas, CPF, negociações). O acesso ao PMO é decidido em pmo.pessoas.
-- Fica numa migration sozinha porque um valor novo de enum não pode ser usado na mesma transação.
alter type public.perfil add value if not exists 'planejamento';
