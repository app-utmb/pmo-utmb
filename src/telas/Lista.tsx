import { useState } from 'react'
import { CartaoAcao, NovaAcao } from '../CartaoAcao'
import { aplicarFiltro, BarraFiltros, FILTRO_VAZIO, type Filtro } from '../Filtros'
import { COLUNAS, PRIO, STATUS_ACAO } from '../lib/cores'
import { salvarAcao, useDados } from '../lib/dados'
import { curta, dias, hoje, relativo } from '../lib/datas'
import type { Acao } from '../lib/tipos'

export function Lista() {
  const d = useDados()
  const [f, setF] = useState<Filtro>(FILTRO_VAZIO)
  const [aberto, setAberto] = useState<string | null>(null)
  const [nova, setNova] = useState(false)
  const [verConcluidas, setVerConcluidas] = useState(false)
  const ref = hoje()
  const lista = aplicarFiltro(d.acoes, f)
  const ord = (l: Acao[]) => [...l].sort((a, b) => a.prioridade - b.prioridade || (a.prazo ?? '9').localeCompare(b.prazo ?? '9'))
  const abertas = lista.filter((a) => a.status !== 'concluido')
  const grupos = [
    { nome: 'Atrasadas', cor: '#B4410C', l: ord(abertas.filter((a) => a.prazo && a.prazo < ref)) },
    { nome: 'Esta semana', cor: '#1A3F9E', l: ord(abertas.filter((a) => a.prazo && a.prazo >= ref && dias(ref, a.prazo) <= 7)) },
    { nome: 'Próximas', cor: '#14181F', l: ord(abertas.filter((a) => a.prazo && dias(ref, a.prazo) > 7)) },
    { nome: 'Sem prazo', cor: '#5B616B', l: ord(abertas.filter((a) => !a.prazo)) },
    { nome: 'Concluídas', cor: '#1F6B33', l: [...lista.filter((a) => a.status === 'concluido')].sort((a, b) => (b.concluida_em ?? '').localeCompare(a.concluida_em ?? '')) },
  ]

  const mudar = async (a: Acao, campos: Partial<Acao>) => {
    try { await salvarAcao(a.id, campos); await d.recarregar() } catch (e) { d.avisar((e as Error).message, 'erro') }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 }}>
        <BarraFiltros f={f} setF={setF} />
        <button className="btn pri" onClick={() => setNova(true)}>+ Nova ação</button>
      </div>
      {grupos.map((g) => {
        const fechado = g.nome === 'Concluídas' && !verConcluidas
        if (g.l.length === 0 && g.nome !== 'Atrasadas' && g.nome !== 'Esta semana') return null
        return (
          <div key={g.nome} className="card" style={{ padding: '16px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <h2 style={{ color: g.cor }}>{g.nome} <span className="sub" style={{ fontWeight: 400 }}>· {g.l.length}</span></h2>
              {g.nome === 'Concluídas' && <button className="lnk" style={{ fontSize: 13, color: '#1E4FD0' }} onClick={() => setVerConcluidas(!verConcluidas)}>{verConcluidas ? 'Esconder' : 'Mostrar'}</button>}
            </div>
            {g.l.length === 0 && <div className="vazio">Nada.</div>}
            {!fechado && g.l.length > 0 && (
              <div style={{ overflowX: 'auto' }}>
                <table className="tab-lista">
                  <thead><tr><th>Ação</th><th>Projeto</th><th>Responsável</th><th>Prazo</th><th>Prioridade</th><th>Status</th></tr></thead>
                  <tbody>
                    {g.l.map((a) => {
                      const pode = d.podeEditarAcao(a)
                      return (
                        <tr key={a.id}>
                          <td style={{ minWidth: 260 }}>
                            <button className="lnk" style={{ fontWeight: 500 }} onClick={() => setAberto(a.id)}>{a.titulo}</button>
                            {a.travada && <div className="trava">Travada{a.motivo_travamento ? `: ${a.motivo_travamento}` : ''}</div>}
                          </td>
                          <td className="sub">{d.projeto(a.projeto_id)?.nome}</td>
                          <td>{d.nome(a.responsavel_id)}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>{a.prazo ? curta(a.prazo) : '—'}{a.prazo && a.status !== 'concluido' && <div className="sub" style={{ fontSize: 12 }}>{relativo(a.prazo)}</div>}</td>
                          <td>
                            <select className="sel" disabled={!pode} value={a.prioridade} style={{ background: PRIO[a.prioridade].bg, color: PRIO[a.prioridade].fg, borderColor: 'transparent', fontWeight: 600 }}
                              onChange={(e) => mudar(a, { prioridade: Number(e.target.value) as 1 | 2 | 3 })} aria-label="Prioridade">
                              {([1, 2, 3] as const).map((p) => <option key={p} value={p}>{PRIO[p].nome}</option>)}
                            </select>
                          </td>
                          <td>
                            <select className="sel" disabled={!pode} value={a.status} style={{ background: STATUS_ACAO[a.status].bg, color: STATUS_ACAO[a.status].fg, borderColor: 'transparent', fontWeight: 600 }}
                              onChange={(e) => mudar(a, { status: e.target.value as Acao['status'] })} aria-label="Status">
                              {COLUNAS.map((s) => <option key={s} value={s}>{STATUS_ACAO[s].nome}</option>)}
                            </select>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )
      })}
      {aberto && <CartaoAcao id={aberto} fechar={() => setAberto(null)} />}
      {nova && <NovaAcao projetoId={f.projeto || undefined} fechar={() => setNova(false)} />}
    </div>
  )
}
