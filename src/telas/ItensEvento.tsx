import { useCallback, useEffect, useState } from 'react'
import { Campo, Chip, Modal, plural } from '../componentes'
import { useDados } from '../lib/dados'
import { ok, supabase } from '../lib/supabase'
import type { CategoriaItem, ItemEvento, Projeto, SituacaoItem } from '../lib/tipos'

const CATEGORIAS: Record<CategoriaItem, string> = {
  camisetas: 'Camisetas', trofeus: 'Troféu e medalha', kit: 'Sacochila e pulseira', brindes: 'Brindes', alimentacao: 'Alimentação', ativacoes: 'Ativações',
  estrutura: 'Estrutura de produção', percurso: 'Estrutura de percurso', comunicacao: 'Comunicação visual', outros: 'Outros',
}
const SITUACAO: Record<SituacaoItem, { nome: string; bg: string; fg: string }> = {
  definido: { nome: 'Definido', bg: '#E3F2E6', fg: '#1F6B33' },
  a_definir: { nome: 'A definir', bg: '#FFF4D6', fg: '#7A5512' },
  nao_tera: { nome: 'Não terá', bg: '#F4F5F2', fg: '#6B7168' },
}
const chaves = <K extends string>(o: Record<K, unknown>) => Object.keys(o) as K[]

/** O que o evento terá, por categoria. Aparece em projetos do tipo evento e em qualquer um que já tenha itens. */
export function ItensEvento({ p, abrirAcao }: { p: Projeto; abrirAcao: (id: string) => void }) {
  const d = useDados()
  const [itens, setItens] = useState<ItemEvento[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<SituacaoItem | null>(null)
  const [editando, setEditando] = useState<{ item?: ItemEvento; categoria?: CategoriaItem } | null>(null)
  const [criando, setCriando] = useState<string | null>(null)
  const pode = d.podeCriarAcao(p.id)

  const carregar = useCallback(async () => {
    const r = await supabase.from('itens_evento').select('*').eq('projeto_id', p.id).order('ordem').order('criado_em')
    if (r.error) setErro(r.error.message)
    else { setErro(null); setItens(r.data as ItemEvento[]) }
  }, [p.id])
  useEffect(() => { carregar() }, [carregar])

  const mudarSituacao = async (i: ItemEvento, situacao: SituacaoItem) => {
    try { ok(await supabase.from('itens_evento').update({ situacao }).eq('id', i.id).select('id')); await carregar() } catch (e) { d.avisar((e as Error).message, 'erro') }
  }
  const virarAcao = async (i: ItemEvento) => {
    setCriando(i.id)
    try {
      const r = await supabase.rpc('item_vira_acao', { p_item: i.id })
      if (r.error) throw new Error(r.error.message)
      await Promise.all([carregar(), d.recarregar()])
      d.avisar('Ação criada no Backlog. Falta o prazo.')
      abrirAcao(r.data as string)
    } catch (e) { d.avisar((e as Error).message, 'erro') } finally { setCriando(null) }
  }

  if (p.tipo !== 'evento' && !itens?.length) return null
  const lista = (itens ?? []).filter((i) => !filtro || i.situacao === filtro)
  const grupos = chaves(CATEGORIAS).map((c) => ({ c, l: lista.filter((i) => i.categoria === c) })).filter((g) => g.l.length)

  return (
    <div className="card">
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <h2>Itens do evento</h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {!!itens?.length && chaves(SITUACAO).map((s) => (
            <button key={s} className={`pick ${filtro === s ? 'on' : ''}`} aria-pressed={filtro === s} onClick={() => setFiltro(filtro === s ? null : s)}>
              {SITUACAO[s].nome} {itens.filter((i) => i.situacao === s).length}
            </button>
          ))}
          {pode && <button className="btn" onClick={() => setEditando({})}>+ Item</button>}
        </div>
      </div>
      {erro && <div className="vazio" style={{ color: '#B4410C' }}>Não deu para carregar os itens: {erro}</div>}
      {!erro && itens && grupos.length === 0 && <div className="vazio">{filtro ? 'Nenhum item nesta situação.' : 'Nenhum item ainda: camisetas, troféus, brindes, alimentação, estrutura e comunicação visual entram aqui.'}</div>}
      <div className="itens">
        {grupos.map(({ c, l }) => (
          <section key={c}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
              <h3>{CATEGORIAS[c]} <span className="sub" style={{ fontWeight: 400 }}>· {plural(l.length, 'item', 'itens')}</span></h3>
              {pode && <button className="lnk" style={{ fontSize: 13, color: '#1E4FD0' }} aria-label={`Incluir item em ${CATEGORIAS[c]}`} onClick={() => setEditando({ categoria: c })}>+ item</button>}
            </div>
            {l.map((i) => {
              const acao = i.acao_id ? d.acoes.find((a) => a.id === i.acao_id) : undefined
              const s = SITUACAO[i.situacao]
              const nome = <>{i.nome}{i.quantidade != null && <span style={{ fontWeight: 700 }}> · {i.quantidade}</span>}</>
              const cor = i.situacao === 'nao_tera' ? '#6B7168' : undefined
              return (
                <div key={i.id} className="row" style={{ alignItems: 'flex-start' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {pode ? <button className="lnk" style={{ fontWeight: 500, color: cor }} onClick={() => setEditando({ item: i })}>{nome}</button> : <div style={{ fontSize: 14, fontWeight: 500, color: cor }}>{nome}</div>}
                    {(i.responsavel_id || i.observacao) && <div className="sub">{[i.responsavel_id && d.nome(i.responsavel_id), i.observacao].filter(Boolean).join(' · ')}</div>}
                    <div>{acao ? <button className="lnk" style={{ fontSize: 13, color: '#1E4FD0' }} onClick={() => abrirAcao(acao.id)}>Ver ação</button>
                      : pode && i.situacao !== 'nao_tera' && <button className="lnk" style={{ fontSize: 13, color: '#1E4FD0' }} disabled={criando === i.id} onClick={() => virarAcao(i)}>Virar ação</button>}</div>
                  </div>
                  {pode ? (
                    <select className="sel" style={{ background: s.bg, color: s.fg, borderColor: 'transparent', fontWeight: 600 }} aria-label={`Situação de ${i.nome}`} value={i.situacao} onChange={(e) => mudarSituacao(i, e.target.value as SituacaoItem)}>
                      {chaves(SITUACAO).map((x) => <option key={x} value={x}>{SITUACAO[x].nome}</option>)}
                    </select>
                  ) : <Chip bg={s.bg} fg={s.fg}>{s.nome}</Chip>}
                </div>
              )
            })}
          </section>
        ))}
      </div>
      {editando && <EditarItem p={p} item={editando.item} categoria={editando.categoria} ordem={Math.max(0, ...(itens ?? []).map((i) => i.ordem)) + 1} salvo={carregar} fechar={() => setEditando(null)} />}
    </div>
  )
}

function EditarItem({ p, item, categoria, ordem, salvo, fechar }: { p: Projeto; item?: ItemEvento; categoria?: CategoriaItem; ordem: number; salvo: () => Promise<void>; fechar: () => void }) {
  const d = useDados()
  const [f, setF] = useState({
    nome: item?.nome ?? '', categoria: item?.categoria ?? categoria ?? 'camisetas', quantidade: item?.quantidade?.toString() ?? '',
    situacao: item?.situacao ?? 'a_definir', responsavel_id: item?.responsavel_id ?? '', observacao: item?.observacao ?? '',
  })
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const salvar = async () => {
    if (!f.nome.trim()) return d.avisar('O item precisa de um nome.', 'erro')
    if (f.quantidade.trim() && !/^\d{1,7}$/.test(f.quantidade.trim())) return d.avisar('A quantidade precisa ser um número inteiro.', 'erro')
    const campos = {
      nome: f.nome.trim(), categoria: f.categoria, situacao: f.situacao, quantidade: f.quantidade.trim() ? Number(f.quantidade) : null,
      responsavel_id: f.responsavel_id || null, observacao: f.observacao.trim() || null,
    }
    try {
      if (item) ok(await supabase.from('itens_evento').update(campos).eq('id', item.id).select('id'))
      else ok(await supabase.from('itens_evento').insert({ ...campos, projeto_id: p.id, ordem }))
      await salvo()
      d.avisar('Item salvo.')
      fechar()
    } catch (e) { d.avisar((e as Error).message, 'erro') }
  }
  const excluir = async () => {
    if (!item || !window.confirm(`Excluir o item ${item.nome}?`)) return
    try { ok(await supabase.from('itens_evento').delete().eq('id', item.id)); await salvo(); fechar() } catch (e) { d.avisar((e as Error).message, 'erro') }
  }
  return (
    <Modal titulo={item ? 'Editar item' : 'Novo item'} fechar={fechar} largura={600}>
      <Campo rotulo="Item"><input className="inp" autoFocus value={f.nome} onChange={set('nome')} /></Campo>
      <div className="grade2">
        <Campo rotulo="Categoria">
          <select className="sel" value={f.categoria} onChange={set('categoria')}>{chaves(CATEGORIAS).map((c) => <option key={c} value={c}>{CATEGORIAS[c]}</option>)}</select>
        </Campo>
        <Campo rotulo="Situação">
          <select className="sel" value={f.situacao} onChange={set('situacao')}>{chaves(SITUACAO).map((s) => <option key={s} value={s}>{SITUACAO[s].nome}</option>)}</select>
        </Campo>
        <Campo rotulo="Quantidade"><input className="sel" inputMode="numeric" value={f.quantidade} onChange={set('quantidade')} placeholder="vazio se não se aplica" /></Campo>
        <Campo rotulo="Responsável">
          <select className="sel" value={f.responsavel_id} onChange={set('responsavel_id')}>
            <option value="">Sem responsável</option>
            {d.pessoas.filter((x) => x.ativo).map((x) => <option key={x.id} value={x.id}>{x.apelido}</option>)}
          </select>
        </Campo>
      </div>
      <Campo rotulo="Observação"><textarea className="ta" value={f.observacao} onChange={set('observacao')} /></Campo>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between' }}>
        <button className="btn pri" onClick={salvar}>Salvar</button>
        {item && <button className="btn perigo" onClick={excluir}>Excluir item</button>}
      </div>
    </Modal>
  )
}
