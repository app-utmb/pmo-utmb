import { useCallback, useEffect, useState } from 'react'
import { Campo, Chip, ChipPrio, ChipStatusAcao, Modal } from './componentes'
import { COLUNAS, PRIO, STATUS_ACAO } from './lib/cores'
import { atrasada, salvarAcao, useDados } from './lib/dados'
import { curta, hoje, relativo } from './lib/datas'
import { ok, supabase } from './lib/supabase'
import type { Acao, StatusAcao } from './lib/tipos'

interface Comentario { id: string; pessoa_id: string | null; texto: string; mencoes: string[]; criado_em: string }
interface Anexo { id: string; nome: string; caminho: string; tamanho: number | null; enviado_por: string | null; criado_em: string }

const ORIGEM: Record<Acao['origem'], string> = { manual: 'criada à mão', template: 'veio do template', reuniao: 'veio de uma reunião', slack: 'veio do Slack' }

export function CartaoAcao({ id, fechar }: { id: string; fechar: () => void }) {
  const d = useDados()
  const acao = d.acoes.find((a) => a.id === id)
  if (!acao) return <Modal titulo="Ação" fechar={fechar}><div className="vazio">Essa ação não existe mais ou foi cancelada.</div></Modal>
  return <Conteudo key={acao.id} acao={acao} fechar={fechar} />
}

function Conteudo({ acao, fechar }: { acao: Acao; fechar: () => void }) {
  const d = useDados()
  const pode = d.podeEditarAcao(acao)
  const [form, setForm] = useState({
    titulo: acao.titulo, descricao: acao.descricao ?? '', area_id: acao.area_id ?? '', responsavel_id: acao.responsavel_id ?? '',
    apoio_ids: acao.apoio_ids, inicio: acao.inicio ?? '', prazo: acao.prazo ?? '', link: acao.link ?? '',
    motivo_travamento: acao.motivo_travamento ?? '', valor_previsto: acao.valor_previsto?.toString() ?? '', valor_real: acao.valor_real?.toString() ?? '',
  })
  const [salvando, setSalvando] = useState(false)
  const [comentarios, setComentarios] = useState<Comentario[]>([])
  const [anexos, setAnexos] = useState<Anexo[]>([])
  const [texto, setTexto] = useState('')
  const projeto = d.projeto(acao.projeto_id)
  const areaFin = d.areas.find((a) => a.nome === 'Financeiro')?.id
  const mostraValores = acao.area_id === areaFin || form.area_id === areaFin || acao.valor_previsto != null || acao.valor_real != null

  const carregarExtras = useCallback(async () => {
    const [c, a] = await Promise.all([
      supabase.from('comentarios').select('*').eq('acao_id', acao.id).order('criado_em'),
      supabase.from('anexos').select('*').eq('acao_id', acao.id).order('criado_em'),
    ])
    if (!c.error) setComentarios(c.data as Comentario[])
    if (!a.error) setAnexos(a.data as Anexo[])
  }, [acao.id])
  useEffect(() => { carregarExtras() }, [carregarExtras])

  const mudar = async (campos: Partial<Acao>, msg?: string) => {
    try {
      await salvarAcao(acao.id, campos)
      await d.recarregar()
      if (msg) d.avisar(msg)
    } catch (e) {
      d.avisar((e as Error).message, 'erro')
    }
  }

  const salvar = async () => {
    if (!form.titulo.trim()) return d.avisar('A ação precisa de um título.', 'erro')
    if (form.inicio && form.prazo && form.prazo < form.inicio) return d.avisar('O prazo não pode ser antes do início.', 'erro')
    setSalvando(true)
    await mudar({
      titulo: form.titulo.trim(), descricao: form.descricao.trim() || null, area_id: form.area_id || null,
      responsavel_id: form.responsavel_id || null, apoio_ids: form.apoio_ids, inicio: form.inicio || null, prazo: form.prazo || null,
      link: form.link.trim() || null, motivo_travamento: acao.travada ? form.motivo_travamento.trim() || null : acao.motivo_travamento,
      valor_previsto: form.valor_previsto ? Number(form.valor_previsto.replace(',', '.')) : null,
      valor_real: form.valor_real ? Number(form.valor_real.replace(',', '.')) : null,
    }, 'Ação salva.')
    setSalvando(false)
  }

  const travar = () => {
    if (acao.travada) return mudar({ travada: false, motivo_travamento: null }, 'Ação destravada.')
    const motivo = window.prompt('O que está travando essa ação?')
    if (motivo === null) return
    return mudar({ travada: true, motivo_travamento: motivo.trim() || null }, 'Ação marcada como travada.')
  }

  const excluir = async () => {
    if (!window.confirm('Cancelar essa ação? Ela sai do quadro, mas fica no histórico.')) return
    await mudar({ status: 'cancelado' }, 'Ação cancelada.')
    fechar()
  }

  // ---------- dependências ----------
  const dependeDe = d.dependencias.filter((x) => x.acao_id === acao.id).map((x) => d.acoes.find((a) => a.id === x.depende_de_id)).filter(Boolean) as Acao[]
  const libera = d.dependencias.filter((x) => x.depende_de_id === acao.id).map((x) => d.acoes.find((a) => a.id === x.acao_id)).filter(Boolean) as Acao[]
  const candidatas = d.acoes.filter((a) => a.projeto_id === acao.projeto_id && a.id !== acao.id && !dependeDe.some((x) => x.id === a.id))
  const addDep = async (outra: string) => {
    const r = await supabase.from('dependencias').insert({ acao_id: acao.id, depende_de_id: outra })
    if (r.error) return d.avisar(r.error.message.includes('ciclo') ? 'Isso criaria um ciclo de dependências.' : r.error.message, 'erro')
    await d.recarregar()
  }
  const tirarDep = async (outra: string) => {
    const r = await supabase.from('dependencias').delete().eq('acao_id', acao.id).eq('depende_de_id', outra)
    if (r.error) return d.avisar(r.error.message, 'erro')
    await d.recarregar()
  }

  // ---------- comentários ----------
  const ativos = d.pessoas.filter((p) => p.ativo)
  const comentar = async () => {
    const t = texto.trim()
    if (!t) return
    const mencoes = ativos.filter((p) => new RegExp(`@${p.apelido.split(' ')[0]}\\b`, 'i').test(t)).map((p) => p.id)
    const r = await supabase.from('comentarios').insert({ acao_id: acao.id, pessoa_id: d.eu.id, texto: t, mencoes })
    if (r.error) return d.avisar(r.error.message, 'erro')
    setTexto('')
    carregarExtras()
    if (mencoes.length) d.avisar(`Comentário enviado. ${mencoes.map((m) => d.nome(m)).join(', ')} recebe aviso no Slack.`)
  }
  const apagarComentario = async (c: Comentario) => {
    const r = await supabase.from('comentarios').delete().eq('id', c.id)
    if (r.error) return d.avisar(r.error.message, 'erro')
    carregarExtras()
  }

  // ---------- anexos ----------
  const enviar = async (arquivos: FileList | null) => {
    if (!arquivos?.length) return
    for (const f of Array.from(arquivos)) {
      if (f.size > 25 * 1024 * 1024) { d.avisar(`${f.name} passa de 25 MB.`, 'erro'); continue }
      const caminho = `${acao.projeto_id}/${acao.id}/${crypto.randomUUID()}-${f.name.replace(/[^\w.\-]+/g, '_')}`
      const up = await supabase.storage.from('pmo-anexos').upload(caminho, f, { contentType: f.type || undefined })
      if (up.error) { d.avisar(`Não deu para enviar ${f.name}: ${up.error.message}`, 'erro'); continue }
      const r = await supabase.from('anexos').insert({ acao_id: acao.id, nome: f.name, caminho, tamanho: f.size, tipo: f.type || null, enviado_por: d.eu.id })
      if (r.error) {
        await supabase.storage.from('pmo-anexos').remove([caminho])
        d.avisar(r.error.message, 'erro')
      }
    }
    carregarExtras()
  }
  const abrirAnexo = async (a: Anexo) => {
    const r = await supabase.storage.from('pmo-anexos').createSignedUrl(a.caminho, 120, { download: a.nome })
    if (r.error) return d.avisar(r.error.message, 'erro')
    window.open(r.data.signedUrl, '_blank', 'noopener')
  }
  const apagarAnexo = async (a: Anexo) => {
    if (!window.confirm(`Apagar ${a.nome}?`)) return
    const s = await supabase.storage.from('pmo-anexos').remove([a.caminho])
    if (s.error) return d.avisar(s.error.message, 'erro')
    const r = await supabase.from('anexos').delete().eq('id', a.id)
    if (r.error) return d.avisar(r.error.message, 'erro')
    carregarExtras()
  }

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })
  const idx = COLUNAS.indexOf(acao.status)

  return (
    <Modal titulo={pode ? <input className="inp" style={{ fontSize: 18, fontWeight: 700 }} value={form.titulo} onChange={set('titulo')} aria-label="Título" /> : acao.titulo} fechar={fechar}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: -6 }}>
        <span className="sub">{projeto?.nome}</span>
        <ChipStatusAcao s={acao.status} />
        <ChipPrio p={acao.prioridade} />
        {acao.travada && <Chip bg="#FCE8DC" fg="#9A3A0B">Travada</Chip>}
        {atrasada(acao) && <Chip bg="#FCE8DC" fg="#9A3A0B">Atrasada {relativo(acao.prazo)}</Chip>}
        <span className="sub">· {ORIGEM[acao.origem]}</span>
      </div>

      {acao.travada && (
        <div style={{ background: '#FDF3E7', border: '1px solid #F5D9B8', borderRadius: 10, padding: 12, fontSize: 14 }}>
          <strong>Travada</strong>{acao.travada_em ? ` desde ${curta(acao.travada_em.slice(0, 10))}` : ''}: {pode ? (
            <input className="inp" style={{ marginTop: 6 }} value={form.motivo_travamento} onChange={set('motivo_travamento')} placeholder="O que está travando" />
          ) : (acao.motivo_travamento ?? 'sem motivo registrado')}
        </div>
      )}

      <div>
        <div className="lbl" style={{ marginBottom: 6 }}>Status</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {COLUNAS.map((s: StatusAcao) => (
            <button key={s} className={`pick ${acao.status === s ? 'on' : ''}`} disabled={!pode} onClick={() => mudar({ status: s }, `Movida para ${STATUS_ACAO[s].nome}.`)}>{STATUS_ACAO[s].nome}</button>
          ))}
          {pode && idx === 2 && acao.responsavel_id === d.eu.id && <span className="sub" style={{ alignSelf: 'center' }}>Você é o responsável: aprovado, mova para Concluído.</span>}
        </div>
      </div>

      <div className="grade3">
        <Campo rotulo="Prioridade">
          <select className="sel" disabled={!pode} value={acao.prioridade} onChange={(e) => mudar({ prioridade: Number(e.target.value) as 1 | 2 | 3 })}>
            {([1, 2, 3] as const).map((p) => <option key={p} value={p}>{PRIO[p].nome}{p === 1 ? ' · mais alta' : p === 3 ? ' · padrão' : ''}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Responsável">
          <select className="sel" disabled={!pode} value={form.responsavel_id} onChange={set('responsavel_id')}>
            <option value="">Sem responsável</option>
            {ativos.map((p) => <option key={p.id} value={p.id}>{p.apelido}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Área">
          <select className="sel" disabled={!pode} value={form.area_id} onChange={set('area_id')}>
            <option value="">Sem área</option>
            {d.areas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Início"><input type="date" className="sel" disabled={!pode} value={form.inicio} onChange={set('inicio')} /></Campo>
        <Campo rotulo="Prazo"><input type="date" className="sel" disabled={!pode} value={form.prazo} onChange={set('prazo')} /></Campo>
        <Campo rotulo="Link"><input className="sel" disabled={!pode} value={form.link} onChange={set('link')} placeholder="https://" /></Campo>
        {mostraValores && <>
          <Campo rotulo="Valor previsto (R$)"><input className="sel" inputMode="decimal" disabled={!pode} value={form.valor_previsto} onChange={set('valor_previsto')} /></Campo>
          <Campo rotulo="Valor real (R$)"><input className="sel" inputMode="decimal" disabled={!pode} value={form.valor_real} onChange={set('valor_real')} /></Campo>
        </>}
      </div>

      <Campo rotulo="Apoio">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {ativos.filter((p) => p.id !== form.responsavel_id).map((p) => {
            const on = form.apoio_ids.includes(p.id)
            return (
              <button key={p.id} type="button" className={`pick ${on ? 'on' : ''}`} disabled={!pode}
                onClick={() => setForm({ ...form, apoio_ids: on ? form.apoio_ids.filter((x) => x !== p.id) : [...form.apoio_ids, p.id] })}>{p.apelido}</button>
            )
          })}
        </div>
      </Campo>

      <Campo rotulo="Descrição">
        <textarea className="ta" disabled={!pode} value={form.descricao} onChange={set('descricao')} rows={4} />
      </Campo>

      {pode && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn pri" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
            <button className="btn" onClick={travar}>{acao.travada ? 'Destravar' : 'Marcar como travada'}</button>
          </div>
          {(d.eGestor || projeto?.dono_id === d.eu.id) && <button className="btn perigo" onClick={excluir}>Cancelar ação</button>}
        </div>
      )}

      <div className="grade2">
        <div>
          <div className="lbl" style={{ marginBottom: 6 }}>Depende de</div>
          {dependeDe.length === 0 && <div className="sub">Nada.</div>}
          {dependeDe.map((a) => (
            <div key={a.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, padding: '3px 0' }}>
              <span style={{ flex: 1 }}>{a.titulo} <span className="sub">· {STATUS_ACAO[a.status].nome}</span></span>
              {pode && <button className="mv" style={{ width: 26, height: 26 }} onClick={() => tirarDep(a.id)} aria-label="Tirar dependência">×</button>}
            </div>
          ))}
          {pode && candidatas.length > 0 && (
            <select className="sel" style={{ marginTop: 6 }} value="" onChange={(e) => e.target.value && addDep(e.target.value)}>
              <option value="">+ depende de…</option>
              {candidatas.map((a) => <option key={a.id} value={a.id}>{a.titulo}</option>)}
            </select>
          )}
        </div>
        <div>
          <div className="lbl" style={{ marginBottom: 6 }}>Libera</div>
          {libera.length === 0 && <div className="sub">Nada.</div>}
          {libera.map((a) => <div key={a.id} style={{ fontSize: 14, padding: '3px 0' }}>{a.titulo} <span className="sub">· {d.nome(a.responsavel_id)}</span></div>)}
        </div>
      </div>

      <div>
        <div className="lbl" style={{ marginBottom: 6 }}>Anexos</div>
        {anexos.map((a) => (
          <div key={a.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, padding: '4px 0' }}>
            <button className="lnk" style={{ fontWeight: 500 }} onClick={() => abrirAnexo(a)}>{a.nome}</button>
            <span className="sub">{a.tamanho ? `${Math.max(1, Math.round(a.tamanho / 1024))} KB · ` : ''}{d.nome(a.enviado_por)}</span>
            {(a.enviado_por === d.eu.id || d.eGestor) && <button className="mv" style={{ width: 26, height: 26, marginLeft: 'auto' }} onClick={() => apagarAnexo(a)} aria-label="Apagar anexo">×</button>}
          </div>
        ))}
        <label className="btn" style={{ marginTop: 6 }}>
          Anexar arquivo
          <input type="file" multiple hidden onChange={(e) => { enviar(e.target.files); e.target.value = '' }} />
        </label>
      </div>

      <div>
        <div className="lbl" style={{ marginBottom: 6 }}>Comentários</div>
        {comentarios.length === 0 && <div className="sub" style={{ marginBottom: 8 }}>Nenhum comentário.</div>}
        {comentarios.map((c) => (
          <div key={c.id} className="row" style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: 1, fontSize: 14, lineHeight: 1.45 }}>
              <strong>{d.nome(c.pessoa_id)}</strong> <span className="sub">{curta(c.criado_em.slice(0, 10))}{c.criado_em.slice(0, 10) === hoje() ? ` ${c.criado_em.slice(11, 16)}` : ''}</span>
              <div style={{ whiteSpace: 'pre-wrap' }}>{c.texto}</div>
            </div>
            {(c.pessoa_id === d.eu.id || d.eGestor) && <button className="mv" style={{ width: 26, height: 26 }} onClick={() => apagarComentario(c)} aria-label="Apagar comentário">×</button>}
          </div>
        ))}
        <textarea className="ta" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva um comentário. Use @Nome para avisar alguém no Slack."
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) comentar() }} />
        <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
          <button className="btn pri" onClick={comentar} disabled={!texto.trim()}>Comentar</button>
          <span className="sub">Mencionar: {ativos.filter((p) => p.email).map((p) => '@' + p.apelido.split(' ')[0]).join(' ')}</span>
        </div>
      </div>
    </Modal>
  )
}

/** Formulário curto para criar uma ação. Nasce em Backlog com P3. */
export function NovaAcao({ projetoId, areaId, fechar }: { projetoId?: string; areaId?: string; fechar: () => void }) {
  const d = useDados()
  const projetosPossiveis = d.projetos.filter((p) => p.status !== 'cancelado' && d.podeCriarAcao(p.id, areaId))
  const [f, setF] = useState({ projeto_id: projetoId ?? projetosPossiveis[0]?.id ?? '', titulo: '', area_id: areaId ?? '', responsavel_id: d.eu.id, prazo: '' })
  const [salvando, setSalvando] = useState(false)
  const criar = async () => {
    if (!f.titulo.trim() || !f.projeto_id) return d.avisar('Escolha o projeto e escreva o título.', 'erro')
    setSalvando(true)
    try {
      ok(await supabase.from('acoes').insert({
        projeto_id: f.projeto_id, titulo: f.titulo.trim(), area_id: f.area_id || null, responsavel_id: f.responsavel_id || null, prazo: f.prazo || null, origem: 'manual',
      }))
      await d.recarregar()
      d.avisar('Ação criada no Backlog com P3.')
      fechar()
    } catch (e) {
      d.avisar((e as Error).message, 'erro')
    } finally {
      setSalvando(false)
    }
  }
  return (
    <Modal titulo="Nova ação" fechar={fechar} largura={560}>
      <Campo rotulo="Título"><input className="inp" autoFocus value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && criar()} /></Campo>
      <div className="grade2">
        <Campo rotulo="Projeto">
          <select className="sel" value={f.projeto_id} onChange={(e) => setF({ ...f, projeto_id: e.target.value })}>
            {projetosPossiveis.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Área">
          <select className="sel" value={f.area_id} onChange={(e) => setF({ ...f, area_id: e.target.value })}>
            <option value="">Sem área</option>
            {d.areas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Responsável">
          <select className="sel" value={f.responsavel_id} onChange={(e) => setF({ ...f, responsavel_id: e.target.value })}>
            <option value="">Sem responsável</option>
            {d.pessoas.filter((p) => p.ativo).map((p) => <option key={p.id} value={p.id}>{p.apelido}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Prazo"><input type="date" className="sel" value={f.prazo} onChange={(e) => setF({ ...f, prazo: e.target.value })} /></Campo>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn pri" onClick={criar} disabled={salvando}>Criar no Backlog</button>
        <button className="btn" onClick={fechar}>Cancelar</button>
      </div>
    </Modal>
  )
}
