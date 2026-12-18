import { useCallback, useEffect, useState } from 'react'
import { Chip, Campo, plural } from '../componentes'
import { useDados } from '../lib/dados'
import { curta } from '../lib/datas'
import { ir } from '../lib/rota'
import { supabase, traduzirErro } from '../lib/supabase'

type Destino = 'pmo' | 'comercial' | 'nao_entra'

interface Reuniao {
  meeting_id: string; titulo: string; data: string; organizador: string | null; organizador_pessoa_id: string | null
  resumo: string | null; notas_url: string | null; destino: Destino; motivo: string; duvida: boolean; aviso: string | null
  processada_em: string | null; erro: string | null; posso_decidir: boolean; pendentes: number; total: number
}
interface Sugestao {
  id: string; meeting_id: string; destino: 'pmo' | 'comercial'; titulo: string; descricao: string | null; trecho: string | null
  projeto_id: string | null; area_id: string | null; responsavel_id: string | null; company_id: string | null
  prazo: string | null; prazo_conferir: boolean; nota: string | null
  status: 'pendente' | 'aprovada' | 'editada' | 'ignorada'; acao_id: string | null; task_id: string | null; ordem: number
}
interface Empresa { id: string; nome: string }

const DESTINO: Record<Destino, { nome: string; bg: string; fg: string }> = {
  pmo: { nome: 'PMO', bg: '#E7EEFB', fg: '#1F4FB3' },
  comercial: { nome: 'Comercial', bg: '#EEF6EC', fg: '#2F6B2A' },
  nao_entra: { nome: 'Não entra', bg: '#F1F2F4', fg: '#5B616B' },
}

/** Quantas sugestões esperam por mim: vai no contador da aba. */
export function useInboxPendentes() {
  const [n, setN] = useState(0)
  useEffect(() => {
    let vivo = true
    const contar = () => supabase.from('v_reunioes').select('pendentes, destino, posso_decidir').then(({ data }) => {
      if (!vivo || !data) return
      setN((data as Reuniao[]).filter((r) => r.posso_decidir).reduce((s, r) => s + r.pendentes + (r.duvida ? 1 : 0), 0))
    })
    contar()
    const t = window.setInterval(contar, 120_000)
    window.addEventListener('pmo:inbox', contar)
    return () => { vivo = false; window.clearInterval(t); window.removeEventListener('pmo:inbox', contar) }
  }, [])
  return n
}

export function Inbox() {
  const d = useDados()
  const [reunioes, setReunioes] = useState<Reuniao[]>([])
  const [sugestoes, setSugestoes] = useState<Sugestao[]>([])
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [aberta, setAberta] = useState<string | null>(null)
  const [verTodas, setVerTodas] = useState(false)

  const carregar = useCallback(async () => {
    const [r, s, e] = await Promise.all([
      supabase.from('v_reunioes').select('*').order('data', { ascending: false }).limit(200),
      supabase.from('sugestoes').select('*').order('ordem'),
      supabase.from('v_empresas').select('*').order('nome'),
    ])
    const erro = r.error ?? s.error ?? e.error
    if (erro) return d.avisar(traduzirErro(erro.message), 'erro')
    setReunioes(r.data as Reuniao[])
    setSugestoes(s.data as Sugestao[])
    setEmpresas(e.data as Empresa[])
    window.dispatchEvent(new Event('pmo:inbox'))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { carregar() }, [carregar])

  const daReuniao = (id: string) => sugestoes.filter((s) => s.meeting_id === id)
  const esperando = reunioes.filter((r) => r.duvida || (r.destino === 'pmo' && (r.pendentes > 0 || !r.processada_em || r.erro)))
  const resto = reunioes.filter((r) => !esperando.includes(r))
  const lista = verTodas ? resto : resto.filter((r) => r.destino === 'pmo')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card">
        <h2 style={{ fontSize: 20, marginBottom: 6 }}>Inbox de reuniões</h2>
        <p className="sub" style={{ margin: 0 }}>
          As reuniões que o comercial já leu chegam aqui. As que não são de uma marca viram sugestões de ação.
          Nada entra no plano sem a aprovação de quem organizou a reunião{d.eu.aprova_todas_sugestoes ? ' (você aprova todas)' : ''}.
        </p>
      </div>

      <div className="card">
        <div className="lbl" style={{ marginBottom: 10 }}>Esperando decisão · {esperando.length}</div>
        {esperando.length === 0 && <div className="vazio">Nada esperando. As reuniões novas aparecem aqui em até meia hora.</div>}
        {esperando.map((r) => (
          <LinhaReuniao key={r.meeting_id} r={r} aberta={aberta === r.meeting_id} abrir={() => setAberta(aberta === r.meeting_id ? null : r.meeting_id)}
            sugestoes={daReuniao(r.meeting_id)} empresas={empresas} recarregar={carregar} />
        ))}
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 10 }}>
          <div className="lbl">Já decididas · {lista.length}</div>
          <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={verTodas} onChange={(e) => setVerTodas(e.target.checked)} /> Mostrar também as do comercial
          </label>
        </div>
        {lista.length === 0 && <div className="vazio">Nenhuma ainda.</div>}
        {lista.map((r) => (
          <LinhaReuniao key={r.meeting_id} r={r} aberta={aberta === r.meeting_id} abrir={() => setAberta(aberta === r.meeting_id ? null : r.meeting_id)}
            sugestoes={daReuniao(r.meeting_id)} empresas={empresas} recarregar={carregar} />
        ))}
      </div>
    </div>
  )
}

function LinhaReuniao({ r, aberta, abrir, sugestoes, empresas, recarregar }: {
  r: Reuniao; aberta: boolean; abrir: () => void; sugestoes: Sugestao[]; empresas: Empresa[]; recarregar: () => Promise<void>
}) {
  const d = useDados()
  const [ocupado, setOcupado] = useState(false)
  const dest = DESTINO[r.destino]

  const destino = async (novo: Destino) => {
    if (novo === 'comercial' && !window.confirm(`Mandar “${r.titulo}” para o comercial? As próximas reuniões com este título seguem o mesmo caminho.`)) return
    setOcupado(true)
    const { error } = await supabase.rpc('mudar_destino_reuniao', { p_meeting: r.meeting_id, p_destino: novo })
    setOcupado(false)
    if (error) return d.avisar(traduzirErro(error.message), 'erro')
    d.avisar(novo === 'pmo' ? 'Reunião no inbox do PMO. As sugestões chegam na próxima leitura.' : novo === 'comercial' ? 'Reunião mandada para o comercial.' : 'Reunião fora do PMO e do comercial.')
    recarregar()
  }
  const lerDeNovo = async () => {
    if (!window.confirm('Ler a reunião de novo? As sugestões ainda pendentes são substituídas; as aprovadas ficam.')) return
    setOcupado(true)
    const { data, error } = await supabase.functions.invoke('pmo-inbox', { body: { modo: 'reprocessar', meeting_id: r.meeting_id } })
    setOcupado(false)
    if (error || data?.erro) return d.avisar(data?.erro ?? error!.message, 'erro')
    d.avisar('Reunião lida de novo.')
    recarregar()
  }

  const pendentes = sugestoes.filter((s) => s.status === 'pendente')
  const situacao = r.erro ? 'Não deu para ler' : r.duvida ? 'Confirme o destino' : r.destino !== 'pmo' ? r.motivo
    : !r.processada_em ? 'Na fila para leitura' : pendentes.length ? plural(pendentes.length, 'sugestão pendente', 'sugestões pendentes')
    : r.total ? plural(r.total, 'sugestão decidida', 'sugestões decididas') : 'Sem ações sugeridas'

  return (
    <div style={{ borderTop: '1px solid var(--linha2)', padding: '10px 0' }}>
      <button className="lnk" onClick={abrir} style={{ display: 'flex', width: '100%', gap: 12, alignItems: 'center', justifyContent: 'space-between' }} aria-expanded={aberta}>
        <span style={{ display: 'flex', gap: 10, alignItems: 'center', minWidth: 0 }}>
          <span style={{ color: 'var(--suave)', fontWeight: 500, fontSize: 13, width: 48, flexShrink: 0 }}>{curta(r.data.slice(0, 10))}</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.titulo}</span>
          <Chip bg={dest.bg} fg={dest.fg}>{dest.nome}</Chip>
          {r.duvida && <Chip bg="#FFF1E6" fg="#B4410C">Dúvida</Chip>}
        </span>
        <span style={{ fontSize: 13, fontWeight: 500, color: r.erro || r.duvida ? '#B4410C' : 'var(--suave)', whiteSpace: 'nowrap' }}>{situacao}</span>
      </button>

      {aberta && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '12px 0 4px 58px' }}>
          <div className="sub" style={{ margin: 0 }}>
            {r.organizador ? `Organizada por ${r.organizador}. ` : ''}{r.motivo}
            {r.notas_url && <> · <a href={r.notas_url} target="_blank" rel="noreferrer">Notas da reunião</a></>}
          </div>
          {r.resumo && <p style={{ margin: 0, fontSize: 14, whiteSpace: 'pre-wrap' }}>{r.resumo}</p>}
          {r.aviso && <div style={{ fontSize: 13, color: '#B4410C' }}>{r.aviso}</div>}
          {r.erro && <div style={{ fontSize: 13, color: '#B4410C' }}>Erro na leitura: {r.erro}</div>}

          {r.posso_decidir ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {r.destino !== 'pmo' && <button className="btn" disabled={ocupado} onClick={() => destino('pmo')}>Trazer para o PMO</button>}
              {r.destino !== 'comercial' && <button className="btn" disabled={ocupado} onClick={() => destino('comercial')}>Mandar para o comercial</button>}
              {r.duvida && <button className="btn" disabled={ocupado} onClick={() => destino(r.destino)}>Confirmar {DESTINO[r.destino].nome}</button>}
              {r.destino !== 'nao_entra' && <button className="btn" disabled={ocupado} onClick={() => destino('nao_entra')}>Não entra em nenhum</button>}
              {r.destino === 'pmo' && (r.processada_em || r.erro) && <button className="btn" disabled={ocupado} onClick={lerDeNovo}>Ler de novo</button>}
            </div>
          ) : (
            <div className="sub" style={{ margin: 0 }}>Quem decide estas sugestões é {r.organizador ?? 'quem organizou a reunião'} ou o Phi.</div>
          )}

          {sugestoes.map((s) => <CartaoSugestao key={s.id} s={s} pode={r.posso_decidir} empresas={empresas} recarregar={recarregar} />)}
        </div>
      )}
    </div>
  )
}

function CartaoSugestao({ s, pode, empresas, recarregar }: { s: Sugestao; pode: boolean; empresas: Empresa[]; recarregar: () => Promise<void> }) {
  const d = useDados()
  const [f, setF] = useState(s)
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => setF(s), [s])
  const mudar = (c: Partial<Sugestao>) => setF((x) => ({ ...x, ...c }))
  const editavel = pode && s.status === 'pendente'

  const decidir = async (decisao: 'aprovar' | 'ignorar' | 'reabrir') => {
    setOcupado(true)
    const campos = decisao === 'aprovar' ? {
      titulo: f.titulo, descricao: f.descricao ?? '', destino: f.destino, projeto_id: f.projeto_id ?? '', area_id: f.area_id ?? '',
      responsavel_id: f.responsavel_id ?? '', company_id: f.company_id ?? '', prazo: f.prazo ?? '',
    } : {}
    const { data, error } = await supabase.rpc('decidir_sugestao', { p_id: s.id, p_decisao: decisao, p_campos: campos })
    setOcupado(false)
    if (error) return d.avisar(traduzirErro(error.message), 'erro')
    if (decisao === 'aprovar') {
      d.avisar(data?.acao_id ? 'Ação criada no plano.' : 'Tarefa criada no comercial.')
      if (data?.acao_id) d.recarregar()
    }
    recarregar()
  }

  const status = { pendente: null, aprovada: 'Aprovada', editada: 'Aprovada com ajustes', ignorada: 'Ignorada' }[s.status]
  const areasDoProjeto = d.areas
  const ativos = d.pessoas.filter((p) => p.ativo)

  return (
    <div style={{ border: '1px solid var(--linha)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10, opacity: s.status === 'ignorada' ? 0.6 : 1 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
        {editavel
          ? <input aria-label="Título" value={f.titulo} onChange={(e) => mudar({ titulo: e.target.value })} style={{ flex: 1, fontWeight: 600 }} />
          : <strong style={{ fontSize: 15 }}>{s.titulo}</strong>}
        {status && <Chip bg={s.status === 'ignorada' ? '#F1F2F4' : '#EEF6EC'} fg={s.status === 'ignorada' ? '#5B616B' : '#2F6B2A'}>{status}</Chip>}
      </div>
      {s.trecho && <div style={{ fontSize: 13, color: 'var(--suave)', borderLeft: '3px solid var(--linha)', paddingLeft: 10 }}>“{s.trecho}”</div>}
      {s.nota && <div style={{ fontSize: 13, color: '#B4410C' }}>{s.nota}</div>}

      {editavel ? (
        <>
          <div className="grade3">
            <Campo rotulo="Vai para">
              <select value={f.destino} onChange={(e) => mudar({ destino: e.target.value as Sugestao['destino'] })}>
                <option value="pmo">Plano (PMO)</option>
                <option value="comercial">Tarefa do comercial</option>
              </select>
            </Campo>
            {f.destino === 'pmo' ? (
              <Campo rotulo="Projeto">
                <select value={f.projeto_id ?? ''} onChange={(e) => mudar({ projeto_id: e.target.value || null })}>
                  <option value="">Escolha…</option>
                  {d.projetos.filter((p) => p.status !== 'cancelado').map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              </Campo>
            ) : (
              <Campo rotulo="Empresa">
                <select value={f.company_id ?? ''} onChange={(e) => mudar({ company_id: e.target.value || null })}>
                  <option value="">Sem empresa</option>
                  {empresas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </Campo>
            )}
            {f.destino === 'pmo' ? (
              <Campo rotulo="Área">
                <select value={f.area_id ?? ''} onChange={(e) => mudar({ area_id: e.target.value || null })}>
                  <option value="">Sem área</option>
                  {areasDoProjeto.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
                </select>
              </Campo>
            ) : <div />}
            <Campo rotulo="Responsável">
              <select value={f.responsavel_id ?? ''} onChange={(e) => mudar({ responsavel_id: e.target.value || null })}>
                <option value="">{f.destino === 'pmo' ? 'Responsável da área' : 'Sem responsável'}</option>
                {ativos.map((p) => <option key={p.id} value={p.id}>{p.apelido}</option>)}
              </select>
            </Campo>
            <Campo rotulo={s.prazo_conferir ? 'Prazo · conferir' : 'Prazo'}>
              <input type="date" value={f.prazo ?? ''} onChange={(e) => mudar({ prazo: e.target.value || null })}
                style={s.prazo_conferir && f.prazo === s.prazo ? { borderColor: '#E8590C' } : undefined} />
            </Campo>
          </div>
          <Campo rotulo="Descrição">
            <textarea rows={2} value={f.descricao ?? ''} onChange={(e) => mudar({ descricao: e.target.value })} />
          </Campo>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn pri" disabled={ocupado || !f.titulo.trim() || (f.destino === 'pmo' && !f.projeto_id)} onClick={() => decidir('aprovar')}>
              {f.destino === 'pmo' ? 'Aprovar e criar ação' : 'Aprovar e criar tarefa no comercial'}
            </button>
            <button className="btn" disabled={ocupado} onClick={() => decidir('ignorar')}>Ignorar</button>
          </div>
        </>
      ) : (
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 13, color: 'var(--suave)', alignItems: 'center' }}>
          <span>{s.destino === 'pmo' ? (d.projeto(s.projeto_id)?.nome ?? 'Sem projeto') : 'Comercial'}</span>
          {s.responsavel_id && <span>· {d.nome(s.responsavel_id)}</span>}
          {s.prazo && <span>· {curta(s.prazo)}</span>}
          {s.acao_id && <button className="lnk" style={{ fontSize: 13 }} onClick={() => ir('acao', s.acao_id!)}>Abrir a ação</button>}
          {pode && s.status === 'ignorada' && <button className="btn" disabled={ocupado} onClick={() => decidir('reabrir')}>Reabrir</button>}
        </div>
      )}
    </div>
  )
}
