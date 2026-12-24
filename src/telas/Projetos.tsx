import { useCallback, useEffect, useState } from 'react'
import { CartaoAcao, NovaAcao } from '../CartaoAcao'
import { Campo, Chip, ChipPrio, ChipStatusAcao, ChipStatusProjeto, Modal, plural } from '../componentes'
import { Gantt, type LinhaGantt } from '../Gantt'
import { STATUS_PROJETO, TIPO } from '../lib/cores'
import { aberta, situacao, SITU, useDados } from '../lib/dados'
import { curta, dias, hoje, periodo, relativo, segunda, somar } from '../lib/datas'
import { ItensEvento } from './ItensEvento'
import { ir } from '../lib/rota'
import { ok, supabase } from '../lib/supabase'
import type { Acao, Modelo, Projeto, StatusProjeto, TipoItem } from '../lib/tipos'

const MODELOS: Record<Modelo, string> = {
  prova_propria: 'Prova própria', evento_teste: 'Evento teste', ativacao: 'Ativação ou institucional', viagem_utmb: 'Viagem a prova UTMB',
  reconhecimento: 'Reconhecimento', lancamento: 'Lançamento', outro: 'Outro',
}

export function Projetos({ param }: { param: string }) {
  const d = useDados()
  const { projetos, eGestor } = d
  const [novo, setNovo] = useState(false)
  const [verCancelados, setVerCancelados] = useState(false)
  const ordenados = [...projetos].filter((p) => p.status !== 'cancelado').sort((a, b) => (a.inicio ?? '9').localeCompare(b.inicio ?? '9'))
  const cancelados = projetos.filter((p) => p.status === 'cancelado')
  const atual = ordenados.find((p) => p.codigo === param || p.id === param) ?? ordenados[0]

  const reativar = async (p: Projeto) => {
    try {
      ok(await supabase.from('projetos').update({ status: 'proposta' }).eq('id', p.id).select('id'))
      await d.recarregar()
      d.avisar(`${p.nome} voltou como proposta, com as ações e os marcos.`)
      ir('projetos', p.codigo ?? p.id)
    } catch (e) { d.avisar((e as Error).message, 'erro') }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        {ordenados.map((p) => (
          <button key={p.id} className={`pick ${p.id === atual?.id ? 'on' : ''}`} onClick={() => ir('projetos', p.codigo ?? p.id)}>
            <span className="ponto" style={{ background: p.id === atual?.id ? '#fff' : TIPO[p.tipo].cor }} />{p.nome}
          </button>
        ))}
        {eGestor && <button className="btn" onClick={() => setNovo(true)}>+ Novo projeto</button>}
        {cancelados.length > 0 && <button className="lnk" style={{ fontSize: 13, color: '#5B616B', marginLeft: 6 }} aria-expanded={verCancelados} onClick={() => setVerCancelados(!verCancelados)}>{verCancelados ? 'Esconder cancelados' : `Cancelados (${cancelados.length})`}</button>}
      </div>
      {verCancelados && cancelados.length > 0 && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {cancelados.map((p) => (
            <div key={p.id} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span>{p.nome} <span className="sub">· {p.quando_texto ?? periodo(p.inicio, p.fim)}</span></span>
              {d.podeEditarProjeto(p) && <button className="btn" onClick={() => reativar(p)}>Reativar</button>}
            </div>
          ))}
        </div>
      )}
      {atual ? <DetalheProjeto key={atual.id} p={atual} /> : <div className="card vazio">Nenhum projeto ainda.</div>}
      {novo && <EditarProjeto fechar={() => setNovo(false)} />}
    </div>
  )
}

function DetalheProjeto({ p }: { p: Projeto }) {
  const d = useDados()
  const [aberto, setAberto] = useState<string | null>(null)
  const [nova, setNova] = useState<{ area?: string } | null>(null)
  const [editar, setEditar] = useState(false)
  const [semana, setSemana] = useState(segunda(hoje()))
  const acoes = d.acoes.filter((a) => a.projeto_id === p.id)
  const marcos = d.marcos.filter((m) => m.projeto_id === p.id).sort((a, b) => (a.data ?? '9').localeCompare(b.data ?? '9'))
  const podeEditar = d.podeEditarProjeto(p)
  const feitas = acoes.filter((a) => a.status === 'concluido').length
  const ref = hoje()

  // Semana: o que está em curso na semana, vence nela ou está atrasado.
  const fimSemana = somar(semana, 6)
  const daSemana = acoes
    .filter((a) => {
      if (a.status === 'concluido') return !!a.concluida_em && a.concluida_em.slice(0, 10) >= semana && a.concluida_em.slice(0, 10) <= fimSemana
      const ini = a.inicio ?? a.prazo
      if (!ini || !a.prazo) return false
      return (ini <= fimSemana && a.prazo >= semana) || (semana === segunda(ref) && a.prazo < semana)
    })
    .sort((a, b) => a.prioridade - b.prioridade || (a.prazo ?? '').localeCompare(b.prazo ?? ''))

  // Gantt das ações, por área
  const comData = acoes.filter((a) => a.prazo).sort((a, b) => {
    const aa = d.area(a.area_id)?.ordem ?? 99, bb = d.area(b.area_id)?.ordem ?? 99
    return aa - bb || (a.inicio ?? a.prazo!).localeCompare(b.inicio ?? b.prazo!)
  })
  const datas = [...comData.flatMap((a) => [a.inicio ?? a.prazo!, a.prazo!]), ...marcos.flatMap((m) => (m.data ? [m.data, m.data_fim ?? m.data] : [])), p.inicio, p.fim].filter(Boolean) as string[]
  const de = datas.length ? somar([...datas].sort()[0], -3) : ref
  const ate = datas.length ? somar([...datas].sort().at(-1)!, 3) : somar(ref, 30)
  const linhas: LinhaGantt[] = [
    ...(marcos.some((m) => m.data) ? [{
      id: 'marcos', nome: <strong style={{ fontSize: 13 }}>Marcos</strong>, barras: [],
      marcos: marcos.filter((m) => m.data).map((m) => ({ data: m.data!, nome: m.nome })),
    }] : []),
    ...comData.map((a) => {
      const s = SITU[situacao(a, ref)]
      return {
        id: a.id,
        nome: (
          <div>
            <button className="lnk" style={{ fontSize: 13, fontWeight: 500 }} onClick={() => setAberto(a.id)}>{a.titulo}</button>
            <div style={{ fontSize: 12, color: '#5B616B' }}>{d.area(a.area_id)?.nome ?? 'Sem área'} · {d.nome(a.responsavel_id)}</div>
          </div>
        ),
        barras: [{ ini: a.inicio ?? a.prazo!, fim: a.prazo!, cor: s.cor, bg: s.cor, titulo: `${a.titulo} · ${s.nome} · ${periodo(a.inicio, a.prazo)}`, onClick: () => setAberto(a.id) }],
      }
    }),
  ]

  const porArea = [...d.areas, { id: '', nome: 'Sem área', ordem: 99 } as (typeof d.areas)[number]]
    .map((ar) => ({ ar, lista: acoes.filter((a) => (a.area_id ?? '') === ar.id).sort((a, b) => Number(a.status === 'concluido') - Number(b.status === 'concluido') || a.prioridade - b.prioridade || (a.prazo ?? '9').localeCompare(b.prazo ?? '9')) }))
    .filter((x) => x.lista.length > 0)

  return (
    <>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <Chip bg={TIPO[p.tipo].cor + '1A'} fg={TIPO[p.tipo].fg}>{TIPO[p.tipo].nome}</Chip>
              <ChipStatusProjeto s={p.status} />
              {p.modelo && <span className="sub">{MODELOS[p.modelo]}</span>}
            </div>
            <h2 style={{ fontSize: 24 }}>{p.nome}</h2>
            <div className="sub">
              {p.quando_texto ?? periodo(p.inicio, p.fim)}{p.local ? ` · ${p.local}` : ''} · dono: {d.nome(p.dono_id)}
              {' · '}Slack: <strong>#{p.slack_canal ?? 'planejamento-2027'}</strong>
            </div>
            {p.descricao && <p style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.5, maxWidth: 820 }}>{p.descricao}</p>}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {d.podeCriarAcao(p.id) && <button className="btn pri" onClick={() => setNova({})}>+ Nova ação</button>}
            {podeEditar && <button className="btn" onClick={() => setEditar(true)}>Editar projeto</button>}
          </div>
        </div>
        <div style={{ maxWidth: 420 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><span className="sub">Andamento</span><span className="sub">{feitas} de {plural(acoes.length, 'ação', 'ações')}</span></div>
          <div className="barra"><div style={{ width: `${acoes.length ? (feitas / acoes.length) * 100 : 0}%` }} /></div>
        </div>
        {podeEditar && <AplicarTemplate p={p} temAcoes={acoes.some((a) => a.origem === 'template')} />}
      </div>

      <div className="card">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <h2>Semana de {curta(semana)} a {curta(fimSemana)}</h2>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button className="mv" onClick={() => setSemana(somar(semana, -7))} aria-label="Semana anterior">‹</button>
            <button className="pick" onClick={() => setSemana(segunda(ref))}>Esta semana</button>
            <button className="mv" onClick={() => setSemana(somar(semana, 7))} aria-label="Próxima semana">›</button>
          </div>
        </div>
        {daSemana.length === 0 && <div className="vazio">Nada nesta semana.</div>}
        {daSemana.map((a) => <LinhaAcao key={a.id} a={a} abrir={() => setAberto(a.id)} />)}
      </div>

      <div className="card">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'baseline', marginBottom: 12 }}>
          <h2>Linha do tempo do projeto</h2>
          {Object.values(SITU).map((s) => <span key={s.nome} style={{ fontSize: 13 }}><span className="ponto" style={{ background: s.cor }} /> {s.nome}</span>)}
        </div>
        {linhas.length ? <Gantt de={de} ate={ate} linhas={linhas} largura={280} /> : <div className="vazio">Sem ações com prazo ainda.</div>}
      </div>

      <ItensEvento p={p} abrirAcao={setAberto} />

      <div className="flex">
        <div className="card" style={{ flex: '999 1 560px' }}>
          <h2>Ações por área</h2>
          {porArea.length === 0 && <div className="vazio">Nenhuma ação ainda.{podeEditar && p.modelo ? ' Aplique o template acima para começar.' : ''}</div>}
          {porArea.map(({ ar, lista }) => (
            <div key={ar.id || 'sem'} style={{ marginTop: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <h3>{ar.nome} <span className="sub" style={{ fontWeight: 400 }}>· {lista.filter(aberta).length} abertas</span></h3>
                {ar.id && d.podeCriarAcao(p.id, ar.id) && <button className="lnk" style={{ fontSize: 13, color: '#1E4FD0' }} onClick={() => setNova({ area: ar.id })}>+ ação</button>}
              </div>
              {lista.map((a) => <LinhaAcao key={a.id} a={a} abrir={() => setAberto(a.id)} />)}
            </div>
          ))}
        </div>
        <div style={{ flex: '1 1 360px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <Marcos p={p} />
          <Participantes p={p} />
        </div>
      </div>

      {aberto && <CartaoAcao id={aberto} fechar={() => setAberto(null)} />}
      {nova && <NovaAcao projetoId={p.id} areaId={nova.area} fechar={() => setNova(null)} />}
      {editar && <EditarProjeto p={p} fechar={() => setEditar(false)} />}
    </>
  )
}

export function LinhaAcao({ a, abrir, mostrarProjeto }: { a: Acao; abrir: () => void; mostrarProjeto?: boolean }) {
  const d = useDados()
  const s = situacao(a)
  return (
    <div className="row">
      <span className="ponto" style={{ background: SITU[s].cor }} title={SITU[s].nome} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <button className="lnk" style={{ fontWeight: 500, textDecoration: a.status === 'concluido' ? 'line-through' : undefined }} onClick={abrir}>{a.titulo}</button>
        <div className="sub">
          {mostrarProjeto && `${d.projeto(a.projeto_id)?.nome} · `}{d.nome(a.responsavel_id)}
          {a.prazo && ` · prazo ${curta(a.prazo)}`}{s === 'late' && ` (${relativo(a.prazo)})`}
          {a.travada && <span className="trava"> · travada{a.motivo_travamento ? `: ${a.motivo_travamento}` : ''}</span>}
        </div>
      </div>
      <ChipPrio p={a.prioridade} />
      <ChipStatusAcao s={a.status} />
    </div>
  )
}

function Marcos({ p }: { p: Projeto }) {
  const d = useDados()
  const [editando, setEditando] = useState<string | 'novo' | null>(null)
  const marcos = d.marcos.filter((m) => m.projeto_id === p.id).sort((a, b) => (a.data ?? '9').localeCompare(b.data ?? '9'))
  const pode = d.podeEditarProjeto(p)
  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h2>Marcos</h2>
        {pode && <button className="lnk" style={{ fontSize: 13, color: '#1E4FD0' }} onClick={() => setEditando('novo')}>+ marco</button>}
      </div>
      {marcos.length === 0 && <div className="vazio">Sem marcos.</div>}
      {marcos.map((m) => (
        <div key={m.id} className="row" style={{ alignItems: 'flex-start' }}>
          <div style={{ width: 52, fontWeight: 700, fontSize: 14 }}>{m.data ? curta(m.data) : '—'}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            {pode ? <button className="lnk" onClick={() => setEditando(m.id)}>{m.nome}</button> : <div style={{ fontWeight: 600, fontSize: 14 }}>{m.nome}</div>}
            <div className="sub">
              {TIPO[m.tipo].nome}{m.critico ? ' · crítico' : ''}{m.data_do_comercial ? ' · data do comercial' : ''}
              {m.data && dias(hoje(), m.data) >= 0 && ` · ${relativo(m.data)}`}
            </div>
            {m.observacao && <div style={{ fontSize: 13, color: '#3A3F47', marginTop: 2 }}>{m.observacao}</div>}
          </div>
          <ChipStatusProjeto s={m.status} />
        </div>
      ))}
      {editando && <EditarMarco p={p} id={editando === 'novo' ? null : editando} fechar={() => setEditando(null)} />}
    </div>
  )
}

function EditarMarco({ p, id, fechar }: { p: Projeto; id: string | null; fechar: () => void }) {
  const d = useDados()
  const m = id ? d.marcos.find((x) => x.id === id) : undefined
  const [f, setF] = useState({
    nome: m?.nome ?? '', tipo: (m?.tipo ?? 'entrega') as TipoItem, data: m?.data_do_comercial ? '' : m?.data ?? '', data_fim: m?.data_do_comercial ? '' : m?.data_fim ?? '',
    data_texto: m?.data_texto ?? '', status: (m?.status ?? 'proposta') as StatusProjeto, critico: m?.critico ?? false, no_calendario: m?.no_calendario ?? true,
    responsavel_id: m?.responsavel_id ?? p.dono_id ?? '', observacao: m?.observacao ?? '',
  })
  const salvar = async () => {
    if (!f.nome.trim()) return d.avisar('O marco precisa de um nome.', 'erro')
    const campos = {
      nome: f.nome.trim(), tipo: f.tipo, status: f.status, critico: f.critico, no_calendario: f.no_calendario, data_texto: f.data_texto.trim() || null,
      responsavel_id: f.responsavel_id || null, observacao: f.observacao.trim() || null,
      ...(m?.data_do_comercial ? {} : { data: f.data || null, data_fim: f.data_fim || null }),
    }
    try {
      if (m) ok(await supabase.from('marcos').update(campos).eq('id', m.id).select('id'))
      else ok(await supabase.from('marcos').insert({ ...campos, projeto_id: p.id }))
      await d.recarregar()
      d.avisar('Marco salvo.')
      fechar()
    } catch (e) { d.avisar((e as Error).message, 'erro') }
  }
  const excluir = async () => {
    if (!m || !window.confirm(`Excluir o marco ${m.nome}?`)) return
    try { ok(await supabase.from('marcos').delete().eq('id', m.id)); await d.recarregar(); fechar() } catch (e) { d.avisar((e as Error).message, 'erro') }
  }
  return (
    <Modal titulo={m ? 'Editar marco' : 'Novo marco'} fechar={fechar} largura={600}>
      <Campo rotulo="Nome"><input className="inp" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo>
      <div className="grade2">
        <Campo rotulo="Tipo">
          <select className="sel" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoItem })}>
            {(Object.keys(TIPO) as TipoItem[]).map((t) => <option key={t} value={t}>{TIPO[t].nome}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Status">
          <select className="sel" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as StatusProjeto })}>
            {(Object.keys(STATUS_PROJETO) as StatusProjeto[]).map((s) => <option key={s} value={s}>{STATUS_PROJETO[s].nome}</option>)}
          </select>
        </Campo>
        {m?.data_do_comercial ? (
          <div className="sub" style={{ gridColumn: '1 / -1' }}>A data deste marco vem do sistema comercial ({periodo(m.data, m.data_fim)}). Mude por lá.</div>
        ) : <>
          <Campo rotulo="Data"><input type="date" className="sel" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></Campo>
          <Campo rotulo="Até (opcional)"><input type="date" className="sel" value={f.data_fim} onChange={(e) => setF({ ...f, data_fim: e.target.value })} /></Campo>
        </>}
        <Campo rotulo="Como escrever a data"><input className="sel" placeholder="ex.: fim de janeiro" value={f.data_texto} onChange={(e) => setF({ ...f, data_texto: e.target.value })} /></Campo>
        <Campo rotulo="Responsável">
          <select className="sel" value={f.responsavel_id} onChange={(e) => setF({ ...f, responsavel_id: e.target.value })}>
            <option value="">Dono do projeto</option>
            {d.pessoas.filter((x) => x.ativo).map((x) => <option key={x.id} value={x.id}>{x.apelido}</option>)}
          </select>
        </Campo>
      </div>
      <div style={{ display: 'flex', gap: 16, fontSize: 14 }}>
        <label><input type="checkbox" checked={f.critico} onChange={(e) => setF({ ...f, critico: e.target.checked })} /> Crítico (avisa 14 e 7 dias antes)</label>
        <label><input type="checkbox" checked={f.no_calendario} onChange={(e) => setF({ ...f, no_calendario: e.target.checked })} /> Aparece no calendário</label>
      </div>
      <Campo rotulo="Observação"><textarea className="ta" value={f.observacao} onChange={(e) => setF({ ...f, observacao: e.target.value })} /></Campo>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between' }}>
        <button className="btn pri" onClick={salvar}>Salvar</button>
        {m && <button className="btn perigo" onClick={excluir}>Excluir marco</button>}
      </div>
    </Modal>
  )
}

interface Participante { projeto_id: string; pessoa_id: string; ida: string | null; volta: string | null; funcao: string | null; custo_previsto: number | null; custo_real: number | null }

function Participantes({ p }: { p: Projeto }) {
  const d = useDados()
  const [lista, setLista] = useState<Participante[]>([])
  const pode = d.eGestor || p.dono_id === d.eu.id || d.eu.papel === 'financeiro'
  const carregar = useCallback(async () => {
    const r = await supabase.from('participantes').select('*').eq('projeto_id', p.id)
    if (!r.error) setLista(r.data as Participante[])
  }, [p.id])
  useEffect(() => { carregar() }, [carregar])
  const brl = (v: number | null) => (v == null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }))
  const mudar = async (pessoa: string, campos: Partial<Participante>) => {
    const r = await supabase.from('participantes').update(campos).eq('projeto_id', p.id).eq('pessoa_id', pessoa).select('pessoa_id')
    if (r.error || !r.data?.length) return d.avisar(r.error?.message ?? 'Sem permissão.', 'erro')
    carregar()
  }
  const add = async (pessoa: string) => {
    const r = await supabase.from('participantes').insert({ projeto_id: p.id, pessoa_id: pessoa, ida: p.tipo === 'viagem' ? p.inicio : null, volta: p.tipo === 'viagem' ? p.fim : null })
    if (r.error) return d.avisar(r.error.message, 'erro')
    carregar()
  }
  const tirar = async (pessoa: string) => {
    const r = await supabase.from('participantes').delete().eq('projeto_id', p.id).eq('pessoa_id', pessoa)
    if (r.error) return d.avisar(r.error.message, 'erro')
    carregar()
  }
  const total = (k: 'custo_previsto' | 'custo_real') => lista.reduce((s, x) => s + (x[k] ?? 0), 0)
  const viagem = p.tipo === 'viagem'
  return (
    <div className="card">
      <h2>{viagem ? 'Quem vai' : 'Equipe'}</h2>
      {lista.length === 0 && <div className="vazio">Ninguém ainda.</div>}
      {lista.map((x) => (
        <div key={x.pessoa_id} className="row" style={{ flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 14, minWidth: 80 }}>{d.nome(x.pessoa_id)}</strong>
          {viagem && pode ? <>
            <input type="date" className="sel" value={x.ida ?? ''} onChange={(e) => mudar(x.pessoa_id, { ida: e.target.value || null })} aria-label="Ida" />
            <input type="date" className="sel" value={x.volta ?? ''} onChange={(e) => mudar(x.pessoa_id, { volta: e.target.value || null })} aria-label="Volta" />
            <input className="sel" style={{ width: 110 }} inputMode="decimal" placeholder="custo prev." defaultValue={x.custo_previsto ?? ''} onBlur={(e) => mudar(x.pessoa_id, { custo_previsto: e.target.value ? Number(e.target.value.replace(',', '.')) : null })} aria-label="Custo previsto" />
            <input className="sel" style={{ width: 110 }} inputMode="decimal" placeholder="custo real" defaultValue={x.custo_real ?? ''} onBlur={(e) => mudar(x.pessoa_id, { custo_real: e.target.value ? Number(e.target.value.replace(',', '.')) : null })} aria-label="Custo real" />
          </> : viagem ? <span className="sub">{curta(x.ida)} a {curta(x.volta)} · {brl(x.custo_previsto)}</span> : <span className="sub">{x.funcao ?? ''}</span>}
          {pode && (d.eGestor || p.dono_id === d.eu.id) && <button className="mv" style={{ width: 26, height: 26, marginLeft: 'auto' }} onClick={() => tirar(x.pessoa_id)} aria-label="Tirar">×</button>}
        </div>
      ))}
      {viagem && lista.length > 0 && <div className="sub" style={{ marginTop: 8 }}>Custo previsto {brl(total('custo_previsto'))} · real {brl(total('custo_real'))}</div>}
      {pode && (
        <select className="sel" style={{ marginTop: 10 }} value="" onChange={(e) => e.target.value && add(e.target.value)}>
          <option value="">+ incluir pessoa</option>
          {d.pessoas.filter((x) => x.ativo && !lista.some((l) => l.pessoa_id === x.id)).map((x) => <option key={x.id} value={x.id}>{x.apelido}</option>)}
        </select>
      )}
    </div>
  )
}

function AplicarTemplate({ p, temAcoes }: { p: Projeto; temAcoes: boolean }) {
  const d = useDados()
  const [ancora, setAncora] = useState(p.data_ancora ?? p.inicio ?? '')
  const [rodando, setRodando] = useState(false)
  if (!p.modelo || p.modelo === 'outro') return null
  const aplicar = async () => {
    if (!ancora) return d.avisar('Escolha a data âncora.', 'erro')
    setRodando(true)
    try {
      const r = await supabase.rpc('aplicar_template', { p_projeto: p.id, p_ancora: ancora })
      if (r.error) throw new Error(r.error.message)
      await d.recarregar()
      d.avisar(r.data ? `${plural(r.data as number, 'ação criada', 'ações criadas')} pelo template.` : 'O template já estava aplicado.')
    } catch (e) { d.avisar((e as Error).message, 'erro') } finally { setRodando(false) }
  }
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', background: '#FBFBF9', border: '1px solid #EEF0EA', borderRadius: 10, padding: '10px 12px' }}>
      <span style={{ fontSize: 14 }}>Template <strong>{MODELOS[p.modelo]}</strong>{temAcoes ? ' aplicado' : ''}. Data âncora</span>
      <input type="date" className="sel" value={ancora} onChange={(e) => setAncora(e.target.value)} />
      <button className="btn" onClick={aplicar} disabled={rodando}>{temAcoes ? 'Completar com o que falta' : 'Aplicar template'}</button>
      <span className="sub">Prazos contam a partir da âncora. Para mudar a âncora depois, use Editar projeto.</span>
    </div>
  )
}

function EditarProjeto({ p, fechar }: { p?: Projeto; fechar: () => void }) {
  const d = useDados()
  const [f, setF] = useState({
    nome: p?.nome ?? '', codigo: p?.codigo ?? '', tipo: (p?.tipo ?? 'evento') as TipoItem, modelo: (p?.modelo ?? '') as Modelo | '',
    status: (p?.status ?? 'proposta') as StatusProjeto, inicio: p?.inicio ?? '', fim: p?.fim ?? '', quando_texto: p?.quando_texto ?? '',
    local: p?.local ?? '', dono_id: p?.dono_id ?? d.eu.id, slack_canal: p?.slack_canal ?? '', descricao: p?.descricao ?? '', data_ancora: p?.data_ancora ?? '',
  })
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const temDoTemplate = p ? d.acoes.some((a) => a.projeto_id === p.id && a.origem === 'template' && a.status === 'backlog') : false

  const salvar = async () => {
    if (!f.nome.trim()) return d.avisar('O projeto precisa de um nome.', 'erro')
    if (f.inicio && f.fim && f.fim < f.inicio) return d.avisar('O fim não pode ser antes do início.', 'erro')
    const campos = {
      nome: f.nome.trim(), codigo: f.codigo.trim() || null, tipo: f.tipo, modelo: f.modelo || null, status: f.status,
      inicio: f.inicio || null, fim: f.fim || null, quando_texto: f.quando_texto.trim() || null, local: f.local.trim() || null,
      dono_id: f.dono_id || null, slack_canal: f.slack_canal.replace(/^#/, '').trim() || null, descricao: f.descricao.trim() || null,
    }
    try {
      if (p) {
        const novaAncora = f.data_ancora || null
        if (novaAncora !== p.data_ancora) {
          let mover = false
          if (p.data_ancora && novaAncora && temDoTemplate) {
            const delta = dias(p.data_ancora, novaAncora)
            mover = window.confirm(`A data âncora mudou ${Math.abs(delta)} dias ${delta > 0 ? 'para frente' : 'para trás'}. Mover junto as ações do template que ainda estão no Backlog?`)
          }
          if (mover) {
            const r = await supabase.rpc('mover_acoes_do_template', { p_projeto: p.id, p_nova_ancora: novaAncora })
            if (r.error) throw new Error(r.error.message)
            d.avisar(`${plural(r.data as number, 'ação movida', 'ações movidas')}.`)
          } else Object.assign(campos, { data_ancora: novaAncora })
        }
        const r = await supabase.from('projetos').update(campos).eq('id', p.id).select('id')
        if (r.error) throw new Error(r.error.message)
      } else {
        const r = await supabase.from('projetos').insert({ ...campos, data_ancora: f.data_ancora || null }).select('codigo, id').single()
        if (r.error) throw new Error(r.error.message)
        ir('projetos', r.data.codigo ?? r.data.id)
      }
      await d.recarregar()
      const cancelou = f.status === 'cancelado'
      d.avisar(cancelou ? 'Projeto cancelado.' : 'Projeto salvo.')
      fechar()
      if (cancelou) ir('projetos')
    } catch (e) { d.avisar((e as Error).message, 'erro') }
  }
  const cancelarProjeto = async () => {
    if (!p || !window.confirm(`Cancelar o projeto ${p.nome}? Ele sai de todas as telas, junto com as ações e os marcos, e os lembretes param. Dá para reativar depois em Cancelados.`)) return
    try { ok(await supabase.from('projetos').update({ status: 'cancelado' }).eq('id', p.id).select('id')); await d.recarregar(); d.avisar('Projeto cancelado.'); fechar(); ir('projetos') } catch (e) { d.avisar((e as Error).message, 'erro') }
  }

  return (
    <Modal titulo={p ? 'Editar projeto' : 'Novo projeto'} fechar={fechar}>
      <div className="grade2">
        <Campo rotulo="Nome"><input className="inp" value={f.nome} onChange={set('nome')} /></Campo>
        <Campo rotulo="Código curto (para o link)"><input className="inp" value={f.codigo} onChange={set('codigo')} placeholder="ex.: bar" /></Campo>
        <Campo rotulo="Tipo">
          <select className="sel" value={f.tipo} onChange={set('tipo')}>{(Object.keys(TIPO) as TipoItem[]).map((t) => <option key={t} value={t}>{TIPO[t].nome}</option>)}</select>
        </Campo>
        <Campo rotulo="Modelo (template)">
          <select className="sel" value={f.modelo} onChange={set('modelo')}>
            <option value="">Nenhum</option>
            {(Object.keys(MODELOS) as Modelo[]).map((m) => <option key={m} value={m}>{MODELOS[m]}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Status">
          <select className="sel" value={f.status} onChange={set('status')}>{(Object.keys(STATUS_PROJETO) as StatusProjeto[]).map((s) => <option key={s} value={s}>{STATUS_PROJETO[s].nome}</option>)}</select>
        </Campo>
        <Campo rotulo="Dono">
          <select className="sel" value={f.dono_id} onChange={set('dono_id')} disabled={!d.eGestor}>
            {d.pessoas.filter((x) => x.ativo && x.papel).map((x) => <option key={x.id} value={x.id}>{x.apelido}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Início"><input type="date" className="sel" value={f.inicio} onChange={set('inicio')} /></Campo>
        <Campo rotulo="Fim"><input type="date" className="sel" value={f.fim} onChange={set('fim')} /></Campo>
        <Campo rotulo="Como escrever o período"><input className="sel" value={f.quando_texto} onChange={set('quando_texto')} placeholder="ex.: novembro, a confirmar" /></Campo>
        <Campo rotulo="Data âncora do template"><input type="date" className="sel" value={f.data_ancora} onChange={set('data_ancora')} /></Campo>
        <Campo rotulo="Local"><input className="sel" value={f.local} onChange={set('local')} /></Campo>
        <Campo rotulo="Canal do Slack"><input className="sel" value={f.slack_canal} onChange={set('slack_canal')} placeholder="vazio: #planejamento-2027" /></Campo>
      </div>
      <Campo rotulo="Descrição"><textarea className="ta" value={f.descricao} onChange={set('descricao')} /></Campo>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between' }}>
        <button className="btn pri" onClick={salvar}>Salvar</button>
        {p && d.eGestor && <button className="btn perigo" onClick={cancelarProjeto}>Cancelar projeto</button>}
      </div>
    </Modal>
  )
}
