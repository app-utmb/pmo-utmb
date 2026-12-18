import { useState } from 'react'
import { CartaoAcao, NovaAcao } from '../CartaoAcao'
import { ChipPrio } from '../componentes'
import { aplicarFiltro, BarraFiltros, FILTRO_VAZIO, type Filtro } from '../Filtros'
import { COLUNAS, STATUS_ACAO } from '../lib/cores'
import { atrasada, salvarAcao, useDados } from '../lib/dados'
import { curta, relativo } from '../lib/datas'
import type { Acao, StatusAcao } from '../lib/tipos'

export function Quadro() {
  const d = useDados()
  const [f, setF] = useState<Filtro>(FILTRO_VAZIO)
  const [aberto, setAberto] = useState<string | null>(null)
  const [nova, setNova] = useState(false)
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [alvo, setAlvo] = useState<StatusAcao | null>(null)
  const lista = aplicarFiltro(d.acoes, f)

  const mover = async (a: Acao, s: StatusAcao) => {
    if (a.status === s) return
    if (!d.podeEditarAcao(a)) return d.avisar('Você não pode mover essa ação.', 'erro')
    try {
      await salvarAcao(a.id, { status: s })
      await d.recarregar()
    } catch (e) { d.avisar((e as Error).message, 'erro') }
  }

  const ordenar = (l: Acao[]) => [...l].sort((a, b) => Number(b.travada) - Number(a.travada) || a.prioridade - b.prioridade || (a.prazo ?? '9').localeCompare(b.prazo ?? '9'))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 }}>
        <BarraFiltros f={f} setF={setF} />
        <button className="btn pri" onClick={() => setNova(true)}>+ Nova ação</button>
      </div>
      <div className="kanban">
        {COLUNAS.map((s, i) => {
          let col = ordenar(lista.filter((a) => a.status === s))
          const total = col.length
          if (s === 'concluido') col = [...col].sort((a, b) => (b.concluida_em ?? '').localeCompare(a.concluida_em ?? '')).slice(0, 30)
          return (
            <div key={s} className={`coluna ${alvo === s ? 'alvo' : ''}`}
              onDragOver={(e) => { if (arrastando) { e.preventDefault(); setAlvo(s) } }}
              onDragLeave={() => setAlvo(null)}
              onDrop={(e) => {
                e.preventDefault()
                const a = d.acoes.find((x) => x.id === arrastando)
                setArrastando(null); setAlvo(null)
                if (a) mover(a, s)
              }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2px 4px 4px' }}>
                <strong style={{ fontSize: 14, color: STATUS_ACAO[s].fg }}>{STATUS_ACAO[s].nome}</strong>
                <span className="sub">{total}{s === 'concluido' && total > 30 ? ' · últimas 30' : ''}</span>
              </div>
              {col.map((a) => {
                const pode = d.podeEditarAcao(a)
                const late = atrasada(a)
                return (
                  <div key={a.id} className={`kcard ${a.travada ? 'trav' : ''}`} draggable={pode}
                    onDragStart={(e) => { setArrastando(a.id); e.dataTransfer.effectAllowed = 'move' }}
                    onDragEnd={() => { setArrastando(null); setAlvo(null) }}
                    style={{ opacity: arrastando === a.id ? 0.5 : 1, cursor: pode ? 'grab' : 'pointer' }}>
                    <button className="lnk" style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35 }} onClick={() => setAberto(a.id)}>{a.titulo}</button>
                    <div className="sub" style={{ fontSize: 12 }}>{d.projeto(a.projeto_id)?.nome} · {d.area(a.area_id)?.nome ?? 'sem área'}</div>
                    {a.travada && <div className="trava">Travada{a.motivo_travamento ? `: ${a.motivo_travamento}` : ''}</div>}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <ChipPrio p={a.prioridade} />
                      <span style={{ fontSize: 12, color: late ? '#B4410C' : '#5B616B', fontWeight: late ? 600 : 400 }}>
                        {d.nome(a.responsavel_id)}{a.prazo ? ` · ${curta(a.prazo)}` : ''}{late ? ` · ${relativo(a.prazo)}` : ''}
                      </span>
                      {pode && (
                        <span style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
                          <button className="mv" style={{ width: 28, height: 28 }} disabled={i === 0} onClick={() => mover(a, COLUNAS[i - 1])} aria-label={`Voltar para ${STATUS_ACAO[COLUNAS[Math.max(i - 1, 0)]].nome}`} title={i > 0 ? `Voltar para ${STATUS_ACAO[COLUNAS[i - 1]].nome}` : undefined}>‹</button>
                          <button className="mv" style={{ width: 28, height: 28 }} disabled={i === 3} onClick={() => mover(a, COLUNAS[i + 1])} aria-label={`Avançar para ${STATUS_ACAO[COLUNAS[Math.min(i + 1, 3)]].nome}`} title={i < 3 ? `Avançar para ${STATUS_ACAO[COLUNAS[i + 1]].nome}` : undefined}>›</button>
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
              {col.length === 0 && <div className="sub" style={{ padding: 8 }}>Nada aqui.</div>}
            </div>
          )
        })}
      </div>
      <p className="sub" style={{ margin: 0 }}>Arraste o cartão ou use as setas. Ação nova entra em Backlog com P3. Em aprovação, quem move para Concluído é o próprio responsável.</p>
      {aberto && <CartaoAcao id={aberto} fechar={() => setAberto(null)} />}
      {nova && <NovaAcao projetoId={f.projeto || undefined} areaId={f.area || undefined} fechar={() => setNova(false)} />}
    </div>
  )
}
