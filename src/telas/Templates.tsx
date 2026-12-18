import { useCallback, useEffect, useState } from 'react'
import { useDados } from '../lib/dados'
import { periodo } from '../lib/datas'
import { ir } from '../lib/rota'
import { supabase } from '../lib/supabase'
import type { Modelo } from '../lib/tipos'

interface Template { id: string; modelo: Modelo; nome: string; ancora: string; descricao: string | null }
interface Item {
  id: string; template_id: string; titulo: string; area_id: string | null; responsavel_id: string | null; responsavel_texto: string | null
  dias_ancora: number; duracao_dias: number; depende_de_item_id: string | null; prioridade: number; ordem: number
}

function quando(n: number) {
  if (n === 0) return 'no dia'
  const s = Math.abs(n) % 7 === 0 && Math.abs(n) >= 7 ? `${Math.abs(n) / 7} sem.` : `${Math.abs(n)} d`
  return n < 0 ? `${s} antes` : `${s} depois`
}

export function Templates() {
  const d = useDados()
  const [templates, setTemplates] = useState<Template[]>([])
  const [itens, setItens] = useState<Item[]>([])
  const [sel, setSel] = useState<string>('')
  const pode = d.eGestor

  const carregar = useCallback(async () => {
    const [t, i] = await Promise.all([supabase.from('templates').select('*').order('nome'), supabase.from('template_itens').select('*').order('dias_ancora').order('ordem')])
    if (t.error || i.error) return d.avisar((t.error ?? i.error)!.message, 'erro')
    setTemplates(t.data as Template[])
    setItens(i.data as Item[])
    setSel((s) => s || (t.data as Template[])[0]?.id || '')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { carregar() }, [carregar])

  const tp = templates.find((t) => t.id === sel)
  const doTp = itens.filter((i) => i.template_id === sel).sort((a, b) => a.dias_ancora - b.dias_ancora || a.ordem - b.ordem)
  const projetos = d.projetos.filter((p) => p.modelo === tp?.modelo && p.status !== 'cancelado')

  const mudar = async (id: string, campos: Partial<Item>) => {
    setItens((l) => l.map((i) => (i.id === id ? { ...i, ...campos } : i)))
    const r = await supabase.from('template_itens').update(campos).eq('id', id)
    if (r.error) { d.avisar(r.error.message, 'erro'); carregar() }
  }
  const novo = async () => {
    const r = await supabase.from('template_itens').insert({ template_id: sel, titulo: 'Nova etapa', dias_ancora: 0, duracao_dias: 1, ordem: doTp.length + 1 })
    if (r.error) return d.avisar(r.error.message, 'erro')
    carregar()
  }
  const apagar = async (i: Item) => {
    if (!window.confirm(`Tirar “${i.titulo}” do template? Ações já criadas nos projetos continuam.`)) return
    const r = await supabase.from('template_itens').delete().eq('id', i.id)
    if (r.error) return d.avisar(r.error.message, 'erro')
    carregar()
  }
  const mudarTemplate = async (campos: Partial<Template>) => {
    if (!tp) return
    setTemplates((l) => l.map((t) => (t.id === tp.id ? { ...t, ...campos } : t)))
    const r = await supabase.from('templates').update(campos).eq('id', tp.id)
    if (r.error) d.avisar(r.error.message, 'erro')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {templates.map((t) => <button key={t.id} className={`pick ${t.id === sel ? 'on' : ''}`} onClick={() => setSel(t.id)}>{t.nome}</button>)}
      </div>
      {tp && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 420px' }}>
              <h2 style={{ fontSize: 22 }}>{tp.nome}</h2>
              <div className="sub">Âncora: <strong>{tp.ancora}</strong>. Cada etapa vira uma ação com prazo contado a partir da âncora. Quem não tem responsável fica com o responsável da área.</div>
              {pode
                ? <textarea className="ta" style={{ minHeight: 48 }} defaultValue={tp.descricao ?? ''} onBlur={(e) => mudarTemplate({ descricao: e.target.value || null })} aria-label="Descrição" />
                : tp.descricao && <p style={{ margin: 0, fontSize: 14 }}>{tp.descricao}</p>}
            </div>
            <div style={{ flex: '0 1 320px' }}>
              <div className="lbl" style={{ marginBottom: 4 }}>Projetos com este modelo</div>
              {projetos.length === 0 && <div className="sub">Nenhum.</div>}
              {projetos.map((p) => (
                <div key={p.id} style={{ fontSize: 14, padding: '3px 0' }}>
                  <button className="lnk" style={{ fontWeight: 500 }} onClick={() => ir('projetos', p.codigo ?? p.id)}>{p.nome}</button>
                  <span className="sub"> · {periodo(p.inicio, p.fim)}{d.acoes.some((a) => a.projeto_id === p.id && a.origem === 'template') ? ' · aplicado' : ''}</span>
                </div>
              ))}
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="tab-lista">
              <thead><tr><th>Etapa</th><th>Área</th><th>Responsável</th><th>Prazo</th><th>Duração</th><th>Depende de</th><th>Prior.</th>{pode && <th />}</tr></thead>
              <tbody>
                {doTp.map((i) => (
                  <tr key={i.id}>
                    <td style={{ minWidth: 240 }}>
                      {pode ? <input className="sel" style={{ width: '100%' }} defaultValue={i.titulo} onBlur={(e) => e.target.value.trim() && e.target.value !== i.titulo && mudar(i.id, { titulo: e.target.value.trim() })} /> : i.titulo}
                    </td>
                    <td>
                      <select className="sel" disabled={!pode} value={i.area_id ?? ''} onChange={(e) => mudar(i.id, { area_id: e.target.value || null })}>
                        <option value="">—</option>{d.areas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
                      </select>
                    </td>
                    <td>
                      <select className="sel" disabled={!pode} value={i.responsavel_id ?? ''} onChange={(e) => mudar(i.id, { responsavel_id: e.target.value || null })}>
                        <option value="">{i.responsavel_texto ?? 'Da área'}</option>{d.pessoas.filter((p) => p.ativo).map((p) => <option key={p.id} value={p.id}>{p.apelido}</option>)}
                      </select>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {pode ? <input className="sel" type="number" style={{ width: 76 }} defaultValue={i.dias_ancora} onBlur={(e) => Number(e.target.value) !== i.dias_ancora && mudar(i.id, { dias_ancora: Number(e.target.value) })} aria-label="Dias da âncora" /> : null}
                      <span className="sub" style={{ marginLeft: 6 }}>{quando(i.dias_ancora)}</span>
                    </td>
                    <td>
                      {pode ? <input className="sel" type="number" min={1} style={{ width: 64 }} defaultValue={i.duracao_dias} onBlur={(e) => Math.max(1, Number(e.target.value)) !== i.duracao_dias && mudar(i.id, { duracao_dias: Math.max(1, Number(e.target.value)) })} aria-label="Duração em dias" /> : i.duracao_dias}
                      <span className="sub"> d</span>
                    </td>
                    <td>
                      <select className="sel" disabled={!pode} value={i.depende_de_item_id ?? ''} onChange={(e) => mudar(i.id, { depende_de_item_id: e.target.value || null })} style={{ maxWidth: 200 }}>
                        <option value="">—</option>{doTp.filter((o) => o.id !== i.id).map((o) => <option key={o.id} value={o.id}>{o.titulo}</option>)}
                      </select>
                    </td>
                    <td>
                      <select className="sel" disabled={!pode} value={i.prioridade} onChange={(e) => mudar(i.id, { prioridade: Number(e.target.value) })}>
                        {[1, 2, 3].map((p) => <option key={p} value={p}>P{p}</option>)}
                      </select>
                    </td>
                    {pode && <td><button className="mv" onClick={() => apagar(i)} aria-label="Tirar etapa">×</button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pode && <div><button className="btn" onClick={novo}>+ Etapa</button></div>}
          <p className="sub" style={{ margin: 0 }}>Mudanças aqui valem para os próximos projetos. Num projeto que já usou o template, “Completar com o que falta” cria só as etapas novas.</p>
        </div>
      )}
    </div>
  )
}
