# PMO Paraty by UTMB — decisões validadas (18/12/2026)

Base: proposta "PMO da UTMB Brasil" (rev 27) e protótipo (versão 1797632473-bd52).
Status: decisões fechadas. **Etapa 1 ainda não liberada.**

## Os 9 pontos

| # | Ponto | Decisão |
|---|---|---|
| 1 | Base | Mesmo Supabase do comercial (comercial-utmb), mesmo login, tabelas no schema `pmo` com RLS. Código em app novo neste repositório (app-utmb/pmo-utmb), projeto próprio na Vercel. |
| 2 | Slack | Canal central #planejamento-2027. Canais de projeto: #experience-day-votu, #programa-utmb-day, #programa-chamonix, #training-camp-paraty, #expo, #audiovisual. O bot Comercial UTMB precisa ser convidado para eles. |
| 3 | Áreas | Marketing, Comunicação, Comercial, Produção, Financeiro, Logística, Gestão. Responsáveis: Marketing e Comunicação = Phi; Comercial = Rafa; Produção = Fernanda; Financeiro = Ana; Logística = Rafa; Gestão = Rafa. |
| 4 | Logins | Phi e Rafa: tudo. Fernanda, Ana e Giovana: veem tudo e editam as próprias ações (Ana também Financeiro e custos). Giovana ganha login só no Planejamento. **Bruno fica fora do sistema.** Gestor de tráfego e fornecedores: sem login, só lembretes no Slack. |
| 5 | Logística | Rafa responde por passagens, hotel e transporte da equipe. |
| 6 | Resumos | Resumo diário às **9h**, segunda a sexta, só quando há algo vencendo em 3 dias ou atrasado. Resumo da semana segunda às **9h** para Phi e Rafa. Demais avisos: dias úteis, 8h–19h, no máximo um por ação por dia. |
| 7 | Gantt / calendário | Todas as datas de 2027 entram, com status Proposta, Confirmado ou A confirmar (propostas tracejadas). |
| 8 | Inbox | "TNB" = UTMB. "Reunião comercial UTMB" (sem marca no título) entra no inbox do PMO, com botão Mandar para o comercial. |
| 9 | Aprovação de sugestões | O organizador de cada reunião aprova as sugestões dela; Phi pode aprovar todas. Organizador sem login no PMO → vai para Phi. |

## Ajustes da revisão de 18/12 (protótipo e proposta atualizados)

- **Quadro**: colunas Backlog, Em andamento, Em aprovação, Concluído (Cancelado fica fora do quadro). Travada é uma marca no card, não uma coluna, com motivo.
- **Prioridade**: campo à parte, P1 a P3. Ação nova nasce no Backlog com P3.
- **Em aprovação → Concluído**: o próprio responsável conclui (Em aprovação é sinal visual).
- **Tipos**: cada projeto/item tem `tipo` (Evento, Viagem, Entrega, Meta) para cor e filtro do calendário **e** um `modelo` de template (Prova própria, Evento teste, Ativação/institucional, Viagem a prova UTMB, Reconhecimento, Lançamento de comunicação) que define o checklist.
- **Itens do evento** (24/12/2026): em cada projeto de evento, a lista do que ele terá (camisetas, troféus, brindes, alimentação, estrutura, comunicação visual), com quantidade, responsável e situação (definido, a definir, não terá). Um item vira ação com um clique.
- **Aba Projetos**: escolher o projeto e ver as ações semana a semana (atrasadas, da semana, no prazo), Gantt do projeto, ações por área, marcos e canal do Slack.
- **Cards**: comentários (com menções) e anexos (Supabase Storage).
- **Rebranding e 5 anos**: projeto com o evento de 5 anos da UTMB no Brasil em Paraty, no fim de janeiro.

## Pendências fora do sistema

- Convidar o bot Comercial UTMB para os canais de projeto.
- A tela Lembretes do protótipo ainda mostra o resumo da semana às 8h30; vale 9h.
