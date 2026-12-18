// Inbox de reuniões do PMO. Roda pelo pg_cron a cada 30 minutos ({"modo":"processar"}).
// 1) Classifica as reuniões novas (PMO, comercial ou fora) com pmo.classificar_novas.
// 2) Para as do PMO, pede ao Claude as ações que saíram dela, ligadas a projeto, área, pessoa e prazo,
//    a partir do que o comercial já extraiu da reunião (resumo, decisões e tarefas sugeridas).
// 3) Grava as sugestões com pmo.gravar_sugestoes. Ninguém recebe ação sem aprovação no inbox.
// {"modo":"reprocessar","meeting_id":"..."}: devolve a reunião para a fila e lê de novo (quem pode decidir).
import Anthropic from 'npm:@anthropic-ai/sdk'
import { adminPmo, cors, json, quemChamou } from '../_shared/pmo.ts'

const MODELO = Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-opus-5-5'
const anthropic = new Anthropic() // ANTHROPIC_API_KEY, o mesmo segredo do comercial

const ESQUEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['sugestoes', 'aviso'],
  properties: {
    aviso: { type: 'string', description: 'Vazio, ou uma frase curta se a reunião tiver pouco conteúdo ou algo estranho.' },
    sugestoes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['titulo', 'descricao', 'destino', 'projeto_id', 'area_id', 'responsavel_id', 'company_id', 'prazo', 'prazo_conferir', 'trecho', 'nota'],
        properties: {
          titulo: { type: 'string', description: 'Ação no infinitivo, curta (até 90 caracteres).' },
          descricao: { type: 'string', description: 'Contexto em uma ou duas frases, ou vazio.' },
          destino: { type: 'string', enum: ['pmo', 'comercial'] },
          projeto_id: { type: 'string', description: 'id de um projeto da lista, ou vazio.' },
          area_id: { type: 'string', description: 'id de uma área da lista, ou vazio.' },
          responsavel_id: { type: 'string', description: 'id de uma pessoa da lista, ou vazio.' },
          company_id: { type: 'string', description: 'id de uma empresa da lista quando a ação é com ela, ou vazio.' },
          prazo: { type: 'string', description: 'AAAA-MM-DD, ou vazio.' },
          prazo_conferir: { type: 'boolean', description: 'true quando o prazo foi deduzido e não dito.' },
          trecho: { type: 'string', description: 'Trecho do material da reunião que sustenta a ação, copiado, até 300 caracteres.' },
          nota: { type: 'string', description: 'Dúvida para quem aprova, ou vazio.' },
        },
      },
    },
  },
}

const SISTEMA = `Você organiza o planejamento anual (PMO) da UTMB Brasil, que realiza provas de trail running como a Paraty by UTMB.
A partir do material de uma reunião interna, liste as ações concretas que alguém da equipe precisa fazer.

Regras:
- Só ações com dono possível e entregável claro. Nada de temas soltos, opiniões ou coisas já feitas.
- destino "pmo": trabalho de planejamento, produção, marketing, comunicação, logística, financeiro, gestão.
  destino "comercial": tratar com patrocinador, expositor ou parceiro comercial específico (proposta, contrato, cobrança, entrega de contrapartida).
- Ligue a projeto, área, pessoa e empresa usando SOMENTE os ids das listas fornecidas. Se não houver um claro, deixe vazio.
- Responsável: quem a reunião disse que faria; se ninguém foi dito, o responsável da área (deixe vazio e a área resolve).
- Prazo: use a data dita. Se só houver referência relativa ("semana que vem", "antes do evento"), calcule a partir da data da reunião
  ou do marco citado e marque prazo_conferir = true. Sem referência nenhuma, deixe vazio.
- trecho: copie a frase do material que justifica a ação.
- No máximo 12 ações. Uma reunião sem ações gera lista vazia.
- Escreva em português do Brasil, frases curtas.`

interface Reuniao {
  id: string; titulo: string; data: string; resumo: string | null; decisoes: string[] | null; tasks_sugeridas: unknown
  organizador: string | null; convidados: string[] | null; motivo: string; duvida: boolean
}

async function lerReuniao(r: Reuniao, contexto: unknown) {
  const material = [
    r.resumo ? `Resumo:\n${r.resumo}` : '',
    r.decisoes?.length ? `Decisões:\n${r.decisoes.map((d) => `- ${d}`).join('\n')}` : '',
    Array.isArray(r.tasks_sugeridas) && r.tasks_sugeridas.length ? `Tarefas que apareceram na reunião:\n${JSON.stringify(r.tasks_sugeridas, null, 1)}` : '',
  ].filter(Boolean).join('\n\n')
  if (!material.trim()) return { sugestoes: [], aviso: 'A reunião não tem resumo nem decisões ainda.' }

  const resposta = await anthropic.beta.messages.create({
    model: MODELO,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: ESQUEMA } },
    system: [
      { type: 'text', text: SISTEMA },
      { type: 'text', text: `Listas para ligar as ações (use só estes ids):\n${JSON.stringify(contexto)}`, cache_control: { type: 'ephemeral' } },
    ],
    messages: [{
      role: 'user',
      content: `Reunião: ${r.titulo}\nData: ${r.data.slice(0, 10)}\nOrganizador: ${r.organizador ?? 'não informado'}\nConvidados: ${(r.convidados ?? []).join(', ') || 'não informado'}\n${r.duvida ? 'Atenção: o título sugere assunto comercial; separe bem o que é do PMO e o que é do comercial.\n' : ''}\n${material}`,
    }],
  } as Parameters<typeof anthropic.beta.messages.create>[0]) as Anthropic.Beta.BetaMessage

  if (resposta.stop_reason === 'refusal') throw new Error('A leitura foi recusada pelo modelo.')
  if (resposta.stop_reason === 'max_tokens') throw new Error('A resposta ficou longa demais.')
  const texto = resposta.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
  return JSON.parse(texto) as { sugestoes: Record<string, unknown>[]; aviso: string }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const corpo = await req.json().catch(() => ({}))
  const quem = await quemChamou(req)
  const db = adminPmo()

  if (corpo.modo === 'reprocessar') {
    if (!quem.servidor && !quem.pessoa) return json({ erro: 'Sem acesso.' }, 403)
    if (!quem.servidor) {
      // A permissão é conferida no banco com o usuário de quem chamou.
      const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
      const { createClient } = await import('npm:@supabase/supabase-js@2')
      const cliente = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
        db: { schema: 'pmo' }, global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false },
      })
      const { error } = await cliente.rpc('reprocessar_reuniao', { p_meeting: corpo.meeting_id })
      if (error) return json({ erro: error.message }, 403)
    } else {
      await db.rpc('reprocessar_reuniao', { p_meeting: corpo.meeting_id })
    }
  } else if (!quem.servidor) {
    return json({ erro: 'Só o servidor processa o inbox.' }, 403)
  }

  const { data: classificadas, error: e1 } = await db.rpc('classificar_novas')
  if (e1) return json({ erro: e1.message }, 500)

  const { data: fila, error: e2 } = await db.rpc('reunioes_para_ler', { p_limite: corpo.modo === 'reprocessar' ? 20 : 5 })
  if (e2) return json({ erro: e2.message }, 500)
  const reunioes = ((fila ?? []) as Reuniao[]).filter((r) => corpo.modo !== 'reprocessar' || r.id === corpo.meeting_id)
  if (!reunioes.length) return json({ classificadas: classificadas?.length ?? 0, lidas: 0 })

  const { data: contexto } = await db.rpc('contexto_inbox')
  const resultado: { reuniao: string; sugestoes?: number; erro?: string }[] = []
  for (const r of reunioes) {
    try {
      const lido = await lerReuniao(r, contexto)
      const { data: n, error } = await db.rpc('gravar_sugestoes', { p_meeting: r.id, p_sugestoes: lido.sugestoes, p_aviso: lido.aviso || null })
      if (error) throw new Error(error.message)
      resultado.push({ reuniao: r.titulo, sugestoes: n as number })
    } catch (e) {
      const msg = e instanceof Anthropic.APIError ? `Claude ${e.status}: ${e.message}` : (e as Error).message
      await db.rpc('gravar_sugestoes', { p_meeting: r.id, p_sugestoes: [], p_erro: msg })
      resultado.push({ reuniao: r.titulo, erro: msg })
    }
  }
  return json({ classificadas: classificadas?.length ?? 0, lidas: resultado.length, resultado })
})
