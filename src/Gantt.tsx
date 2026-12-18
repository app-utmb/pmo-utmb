import type { ReactNode } from 'react'
import { dias, hoje, MESES_LONGOS, somar } from './lib/datas'

export interface BarraGantt {
  ini: string
  fim: string
  cor: string
  bg: string
  tracejado?: boolean
  titulo: string
  rotulo?: string
  onClick?: () => void
}
export interface LinhaGantt {
  id: string
  nome: ReactNode
  barras: BarraGantt[]
  marcos?: { data: string; nome: string }[]
}

/** Gantt simples entre duas datas, com grade por mês (ou por semana em janelas curtas) e a linha de hoje. */
export function Gantt({ de, ate, linhas, largura = 220 }: { de: string; ate: string; linhas: LinhaGantt[]; largura?: number }) {
  const total = Math.max(dias(de, ate) + 1, 1)
  const pos = (d: string) => Math.min(Math.max((dias(de, d) / total) * 100, 0), 100)
  const curto = total <= 120

  const divisoes: { left: number; nome: string }[] = []
  if (curto) {
    let d = de
    const dow = new Date(d + 'T12:00:00Z').getUTCDay()
    d = somar(d, (8 - dow) % 7) // próxima segunda
    for (; d <= ate; d = somar(d, 7)) divisoes.push({ left: pos(d), nome: `${d.slice(8)}/${d.slice(5, 7)}` })
  } else {
    let [a, m] = de.split('-').map(Number)
    for (;;) {
      const d = `${a}-${String(m).padStart(2, '0')}-01`
      if (d > ate) break
      if (d >= de) divisoes.push({ left: pos(d), nome: MESES_LONGOS[m - 1].slice(0, 3) })
      m++
      if (m > 12) { m = 1; a++ }
    }
  }
  const h = hoje()
  const mostraHoje = h >= de && h <= ate
  const cols = { gridTemplateColumns: `${largura}px 1fr` }

  return (
    <div style={{ overflowX: 'auto' }}>
      <div className="gantt">
        <div className="gantt-cab" style={cols}>
          <div />
          <div className="gantt-meses">
            {divisoes.map((d) => <span key={d.left} style={{ left: `${d.left}%` }}>{d.nome}</span>)}
          </div>
        </div>
        {linhas.map((l) => (
          <div key={l.id} className="gantt-lin" style={cols}>
            <div className="gantt-nome">{l.nome}</div>
            <div className="gantt-trilho">
              {divisoes.map((d) => <div key={d.left} className="gantt-grade" style={{ left: `${d.left}%` }} />)}
              {mostraHoje && <div className="gantt-hoje" style={{ left: `${pos(h)}%` }} title="Hoje" />}
              {l.barras.map((b, i) => {
                if (b.fim < de || b.ini > ate) return null
                const left = pos(b.ini)
                const width = Math.max(pos(somar(b.fim, 1)) - left, 0.8)
                return (
                  <div
                    key={i}
                    className="gantt-barra"
                    title={b.titulo}
                    onClick={b.onClick}
                    style={{ left: `${left}%`, width: `${width}%`, background: b.bg, borderColor: b.cor, borderStyle: b.tracejado ? 'dashed' : 'solid' }}
                  >
                    {b.rotulo && width > 8 && (
                      <span style={{ fontSize: 11, fontWeight: 600, color: b.tracejado ? b.cor : '#fff', paddingLeft: 6, whiteSpace: 'nowrap', lineHeight: '14px', display: 'block', overflow: 'hidden' }}>{b.rotulo}</span>
                    )}
                  </div>
                )
              })}
              {(l.marcos ?? []).filter((m) => m.data >= de && m.data <= ate).map((m, i) => (
                <div key={i} className="gantt-marco" style={{ left: `${pos(m.data)}%` }} title={`${m.nome} · ${m.data.slice(8)}/${m.data.slice(5, 7)}`} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
