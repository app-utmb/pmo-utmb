// Lembretes do PMO no Slack. Roda pelo pg_cron a cada 15 minutos em dias úteis ({"modo":"rodar"}).
// A regra de quem recebe o quê está no banco (pmo.lembretes_pendentes, resumo_dia, resumo_semana);
// aqui só se resolve o destino no Slack, respeita o horário de silêncio e registra o envio.
// {"modo":"testar"}: o Phi ou a Rafa veem o que sairia agora, sem enviar nada.
import { adminPmo, cors, dataBR, emSilencio, idDoCanal, json, quemChamou, slack, usuarioSlack } from '../_shared/pmo.ts'

interface Pessoa { id: string; apelido: string; email: string | null; slack_user_id: string | null; silencio_inicio: string; silencio_fim: string; ativo: boolean }
interface Pendente { regra: string; acao_id: string | null; item_id: string | null; pessoa_id: string | null; destino: string; mencionar: string[]; titulo: string; texto: string; link: string }
interface Saida { regra: string; para: string; texto: string; resultado: string }

const APP = (Deno.env.get('PMO_APP_URL') ?? 'https://pmo-utmb.vercel.app').replace(/\/$/, '')

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const corpo = await req.json().catch(() => ({}))
  const modo: 'rodar' | 'testar' = corpo.modo === 'testar' ? 'testar' : 'rodar'
  const quem = await quemChamou(req)
  if (modo === 'rodar' && !quem.servidor) return json({ erro: 'Só o servidor roda os lembretes.' }, 403)
  if (modo === 'testar' && !quem.servidor && quem.pessoa?.papel !== 'gestor') return json({ erro: 'Só o Phi ou a Rafa testam os lembretes.' }, 403)
  const enviar = modo === 'rodar'

  const db = adminPmo()
  const { data: pessoasL } = await db.from('pessoas').select('id, apelido, email, slack_user_id, silencio_inicio, silencio_fim, ativo')
  const pessoas = new Map((pessoasL ?? []).map((p: Pessoa) => [p.id, p]))
  const saidas: Saida[] = []

  const link = (caminho: string, rotulo = 'Abrir no PMO') => (APP ? ` <${APP}/${caminho}|${rotulo}>` : '')
  const mencao = async (id: string) => {
    const p = pessoas.get(id)
    if (!p) return ''
    const u = enviar ? await usuarioSlack(db, p) : p.slack_user_id
    return u ? `<@${u}>` : p.apelido
  }
  const registrar = (r: { regra: string; acao_id?: string | null; item_id?: string | null; pessoa_id?: string | null; canal: string; resultado: string; texto: string }) =>
    enviar ? db.from('lembretes_enviados').insert(r) : Promise.resolve({ error: null })

  /** Manda DM. Devolve o resultado para registrar: enviado, silencio, sem_slack ou erro. */
  const dm = async (pessoaId: string, texto: string) => {
    const p = pessoas.get(pessoaId)
    if (!p || !p.ativo) return 'inativo'
    if (emSilencio(p.silencio_inicio, p.silencio_fim)) return 'silencio'
    const u = enviar ? await usuarioSlack(db, p) : p.slack_user_id ?? (p.email ? 'pelo e-mail' : null)
    if (!u) return 'sem_slack'
    if (enviar) await slack('chat.postMessage', { channel: u, text: texto, unfurl_links: false })
    return 'enviado'
  }
  const canal = async (nome: string, texto: string) => {
    if (!enviar) return 'enviado'
    const id = await idDoCanal(nome)
    if (!id) return 'canal_nao_achado'
    await slack('chat.postMessage', { channel: id, text: texto, unfurl_links: false })
    return 'enviado'
  }

  // 1) Avisos por ação, marcos críticos e menções
  const { data: pend, error: e1 } = await db.rpc('lembretes_pendentes')
  if (e1) return json({ erro: e1.message }, 500)
  for (const l of (pend ?? []) as Pendente[]) {
    let resultado = 'erro'
    let para = l.destino
    let texto = `*${l.titulo}*\n${l.texto}${link(l.link)}`
    try {
      if (l.destino === 'dm') {
        para = pessoas.get(l.pessoa_id!)?.apelido ?? 'sem pessoa'
        resultado = await dm(l.pessoa_id!, texto)
      } else {
        const marcar = (await Promise.all((l.mencionar ?? []).map(mencao))).filter(Boolean)
        if (marcar.length) texto += `\n${[...new Set(marcar)].join(' ')}`
        para = `#${l.destino}`
        resultado = await canal(l.destino, texto)
      }
    } catch (e) {
      resultado = 'erro'
      texto += `\n(${(e as Error).message})`
    }
    saidas.push({ regra: l.regra, para, texto, resultado })
    // Silêncio e erro não são registrados como enviados: a próxima rodada tenta de novo.
    if (resultado !== 'silencio') {
      const { error } = await registrar({ regra: l.regra, acao_id: l.acao_id, item_id: l.item_id, pessoa_id: l.pessoa_id, canal: para, resultado, texto })
      if (error && !error.message.includes('duplicate')) console.error('registrar', error.message)
    }
  }

  // 2) Resumo do dia (9h, dias úteis), por pessoa
  const { data: resumos } = await db.rpc('resumo_dia')
  for (const r of (resumos ?? []) as { pessoa_id: string; itens: { titulo: string; projeto: string; prazo: string; atrasada: boolean; travada: boolean }[] }[]) {
    const atrasadas = r.itens.filter((i) => i.atrasada)
    const proximas = r.itens.filter((i) => !i.atrasada)
    const linha = (i: (typeof r.itens)[number]) => `• ${i.titulo} · ${i.projeto} · ${dataBR(i.prazo)}${i.travada ? ' · travada' : ''}`
    const texto = [
      `*Bom dia, ${pessoas.get(r.pessoa_id)?.apelido ?? ''}.* Seu dia no PMO:`,
      atrasadas.length ? `\n*Atrasadas (${atrasadas.length})*\n${atrasadas.map(linha).join('\n')}` : '',
      proximas.length ? `\n*Vencem até ${dataBR(proximas.at(-1)!.prazo)} (${proximas.length})*\n${proximas.map(linha).join('\n')}` : '',
      link('#/semana', 'Ver minha semana'),
    ].filter(Boolean).join('\n')
    let resultado = 'erro'
    try { resultado = await dm(r.pessoa_id, texto) } catch (e) { console.error('resumo_dia', (e as Error).message) }
    saidas.push({ regra: 'resumo_dia', para: pessoas.get(r.pessoa_id)?.apelido ?? '', texto, resultado })
    if (resultado !== 'silencio') await registrar({ regra: 'resumo_dia', pessoa_id: r.pessoa_id, canal: 'dm', resultado, texto })
  }

  // 3) Resumo da semana (segunda, 9h), no canal central
  const { data: sem } = await db.rpc('resumo_semana')
  if (sem) {
    const s = sem as { dia: string; canal: string; mencionar: string[]; concluidas: number; atrasadas: { projeto: string; n: number }[]; travadas: { projeto: string; titulo: string; motivo: string | null }[]; semana: number; marcos: { projeto: string; nome: string; data: string; critico: boolean }[]; inbox: number }
    const marcar = (await Promise.all(s.mencionar.map(mencao))).filter(Boolean).join(' ')
    const totalAtraso = s.atrasadas.reduce((n, x) => n + x.n, 0)
    const texto = [
      `*Resumo da semana · ${s.dia}*${marcar ? ` ${marcar}` : ''}`,
      `Concluídas nos últimos 7 dias: *${s.concluidas}* · vencem nesta semana: *${s.semana}* · atrasadas: *${totalAtraso}*`,
      s.atrasadas.length ? `*Atrasos por projeto:* ${s.atrasadas.map((x) => `${x.projeto} (${x.n})`).join(', ')}` : '',
      s.travadas.length ? `*Travadas:*\n${s.travadas.map((t) => `• ${t.projeto} · ${t.titulo}${t.motivo ? `: ${t.motivo}` : ''}`).join('\n')}` : '',
      s.marcos.length ? `*Marcos nas próximas 2 semanas:*\n${s.marcos.map((m) => `• ${dataBR(m.data)} · ${m.nome} (${m.projeto})${m.critico ? ' · crítico' : ''}`).join('\n')}` : '',
      s.inbox ? `*Inbox de reuniões:* ${s.inbox} sugestões esperando aprovação.${link('#/inbox', 'Abrir o inbox')}` : '',
      link('#/painel', 'Abrir o painel'),
    ].filter(Boolean).join('\n')
    let resultado = 'erro'
    try { resultado = await canal(s.canal, texto) } catch (e) { console.error('resumo_semana', (e as Error).message) }
    saidas.push({ regra: 'resumo_semana', para: `#${s.canal}`, texto, resultado })
    await registrar({ regra: 'resumo_semana', canal: s.canal, resultado, texto })
  }

  return json({ modo, total: saidas.length, enviados: saidas.filter((s) => s.resultado === 'enviado').length, saidas })
})
