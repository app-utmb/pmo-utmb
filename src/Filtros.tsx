import { useDados } from './lib/dados'
import type { Acao } from './lib/tipos'

export interface Filtro { projeto: string; pessoa: string; area: string; busca: string }
export const FILTRO_VAZIO: Filtro = { projeto: '', pessoa: '', area: '', busca: '' }

export function aplicarFiltro(l: Acao[], f: Filtro) {
  const q = f.busca.trim().toLowerCase()
  return l.filter((a) =>
    (!f.projeto || a.projeto_id === f.projeto) &&
    (!f.pessoa || a.responsavel_id === f.pessoa || a.apoio_ids.includes(f.pessoa)) &&
    (!f.area || a.area_id === f.area) &&
    (!q || a.titulo.toLowerCase().includes(q)))
}

export function BarraFiltros({ f, setF }: { f: Filtro; setF: (f: Filtro) => void }) {
  const d = useDados()
  const ativo = f.projeto || f.pessoa || f.area || f.busca
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <input className="sel" style={{ minWidth: 180 }} placeholder="Buscar ação" value={f.busca} onChange={(e) => setF({ ...f, busca: e.target.value })} aria-label="Buscar" />
      <select className="sel" value={f.projeto} onChange={(e) => setF({ ...f, projeto: e.target.value })} aria-label="Projeto">
        <option value="">Todos os projetos</option>
        {d.projetos.filter((p) => p.status !== 'cancelado').map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
      </select>
      <select className="sel" value={f.pessoa} onChange={(e) => setF({ ...f, pessoa: e.target.value })} aria-label="Pessoa">
        <option value="">Todas as pessoas</option>
        {d.pessoas.filter((p) => p.ativo).map((p) => <option key={p.id} value={p.id}>{p.apelido}</option>)}
      </select>
      <select className="sel" value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} aria-label="Área">
        <option value="">Todas as áreas</option>
        {d.areas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
      </select>
      <button className={`pick ${f.pessoa === d.eu.id ? 'on' : ''}`} onClick={() => setF({ ...f, pessoa: f.pessoa === d.eu.id ? '' : d.eu.id })}>Só as minhas</button>
      {ativo && <button className="lnk" style={{ fontSize: 13, color: '#5B616B' }} onClick={() => setF(FILTRO_VAZIO)}>Limpar filtros</button>}
    </div>
  )
}
