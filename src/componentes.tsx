import { useEffect, type ReactNode } from 'react'
import { PRIO, STATUS_ACAO, STATUS_PROJETO, TIPO } from './lib/cores'
import type { StatusAcao, StatusProjeto, TipoItem } from './lib/tipos'

export function Chip({ bg, fg, children, title }: { bg: string; fg: string; children: ReactNode; title?: string }) {
  return <span className="chip" style={{ background: bg, color: fg }} title={title}>{children}</span>
}

export const ChipStatusProjeto = ({ s }: { s: StatusProjeto }) => <Chip {...STATUS_PROJETO[s]}>{STATUS_PROJETO[s].nome}</Chip>
export const ChipStatusAcao = ({ s }: { s: StatusAcao }) => <Chip {...STATUS_ACAO[s]}>{STATUS_ACAO[s].nome}</Chip>
export const ChipPrio = ({ p }: { p: 1 | 2 | 3 }) => <Chip {...PRIO[p]} title="Prioridade">{PRIO[p].nome}</Chip>

export function Tipo({ t }: { t: TipoItem }) {
  return <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', color: TIPO[t].fg }}>{TIPO[t].nome}</span>
}

export function Modal({ titulo, fechar, children, largura }: { titulo: ReactNode; fechar: () => void; children: ReactNode; largura?: number }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && fechar()
    window.addEventListener('keydown', f)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', f)
      document.body.style.overflow = antes
    }
  }, [fechar])
  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && fechar()}>
      <div className="modal" role="dialog" aria-modal="true" style={largura ? { width: `min(${largura}px, 100%)` } : undefined}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
          <h2 style={{ fontSize: 20, lineHeight: 1.3 }}>{titulo}</h2>
          <button className="mv" onClick={fechar} aria-label="Fechar">×</button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Campo({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <label className="campo">
      <span className="lbl">{rotulo}</span>
      {children}
    </label>
  )
}

export function Kpi({ rotulo, valor, detalhe, cor }: { rotulo: string; valor: ReactNode; detalhe?: ReactNode; cor?: string }) {
  return (
    <div className="card">
      <div className="lbl">{rotulo}</div>
      <div className="kpi" style={{ color: cor }}>{valor}</div>
      {detalhe && <div className="sub">{detalhe}</div>}
    </div>
  )
}

export function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`
}
