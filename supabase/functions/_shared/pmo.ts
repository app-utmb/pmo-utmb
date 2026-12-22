// Utilitários das funções do PMO. Mesmo projeto Supabase e mesmo bot do Slack do comercial.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

const URL_SB = Deno.env.get('SUPABASE_URL')!
const CHAVE_SERVIDOR = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

/** Cliente do servidor no schema pmo (ignora RLS). */
// deno-lint-ignore no-explicit-any
export type Db = SupabaseClient<any, any, any>
export function adminPmo(): Db {
  return createClient(URL_SB, CHAVE_SERVIDOR, { db: { schema: 'pmo' }, auth: { persistSession: false } })
}

function payloadJwt(token: string): Record<string, unknown> | null {
  try {
    const p = token.split('.')[1]
    return JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(p.length / 4) * 4, '=')))
  } catch {
    return null
  }
}

/** Quem chamou: o servidor (cron, chave do servidor) ou uma pessoa do PMO (com papel). */
export async function quemChamou(req: Request): Promise<{ servidor: true } | { servidor: false; pessoa: { id: string; papel: string | null; apelido: string } | null }> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return { servidor: false, pessoa: null }
  if (token === CHAVE_SERVIDOR || payloadJwt(token)?.role === 'service_role') return { servidor: true }
  const cliente = createClient(URL_SB, Deno.env.get('SUPABASE_ANON_KEY') ?? CHAVE_SERVIDOR, {
    db: { schema: 'pmo' }, global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false },
  })
  const { data } = await cliente.rpc('entrar')
  return { servidor: false, pessoa: data?.acesso ? data.pessoa : null }
}

// ---------- Slack ----------
const SLACK = Deno.env.get('SLACK_BOT_TOKEN') ?? ''

export async function slack(metodo: string, corpo: Record<string, unknown>) {
  const r = await fetch(`https://slack.com/api/${metodo}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${SLACK}`, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(corpo),
  })
  const d = await r.json()
  if (!d.ok) throw new Error(`Slack ${metodo}: ${d.error}`)
  return d
}

async function slackGet(metodo: string, params: Record<string, string>) {
  const r = await fetch(`https://slack.com/api/${metodo}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${SLACK}` } })
  const d = await r.json()
  if (!d.ok) throw new Error(`Slack ${metodo}: ${d.error}`)
  return d
}

let canais: Map<string, string> | null = null
let canaisLidosEm = 0
/** Id do canal pelo nome (sem #). O bot precisa estar no canal para postar. */
export async function idDoCanal(nome: string): Promise<string | null> {
  const canal = nome.replace(/^#/, '')
  // Canal que não está na lista: lê de novo (o bot pode ter sido convidado depois), no máximo a cada 30 segundos.
  if (!canais || (!canais.has(canal) && Date.now() - canaisLidosEm > 30_000)) {
    canaisLidosEm = Date.now()
    canais = new Map()
    let cursor = ''
    do {
      const d = await slackGet('conversations.list', { limit: '1000', exclude_archived: 'true', types: 'public_channel,private_channel', ...(cursor ? { cursor } : {}) })
      for (const c of d.channels) canais.set(c.name, c.id)
      cursor = d.response_metadata?.next_cursor ?? ''
    } while (cursor)
  }
  return canais.get(canal) ?? null
}

/** Usuário do Slack da pessoa: usa o salvo ou procura pelo e-mail e salva. */
export async function usuarioSlack(db: Db, p: { id: string; email: string | null; slack_user_id: string | null }) {
  if (p.slack_user_id) return p.slack_user_id
  if (!p.email) return null
  try {
    const d = await slackGet('users.lookupByEmail', { email: p.email })
    await db.from('pessoas').update({ slack_user_id: d.user.id }).eq('id', p.id)
    p.slack_user_id = d.user.id
    return d.user.id as string
  } catch {
    return null
  }
}

/** Hora e minuto agora em São Paulo, como 'HH:MM'. */
export function horaSaoPaulo(agora = new Date()) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false }).format(agora)
}

/** Dentro do horário de silêncio (ex.: 19:00 a 08:00, que atravessa a meia-noite). */
export function emSilencio(inicio: string, fim: string, agora = horaSaoPaulo()) {
  const i = inicio.slice(0, 5), f = fim.slice(0, 5)
  return i <= f ? agora >= i && agora < f : agora >= i || agora < f
}

export function dataBR(d: string) {
  const [, m, dia] = d.split('-')
  return `${dia}/${m}`
}
