import { useState } from 'react'
import { Campo, Modal } from '../componentes'
import { useDados } from '../lib/dados'
import { supabase, traduzirErro } from '../lib/supabase'
import type { Area, Papel, Pessoa } from '../lib/tipos'

const PAPEL: Record<Papel, string> = { gestor: 'Gestor (edita tudo)', equipe: 'Equipe', financeiro: 'Financeiro' }

export function AreasPessoas() {
  const d = useDados()
  const pode = d.eGestor
  const [pessoaAberta, setPessoaAberta] = useState<Pessoa | 'nova' | null>(null)

  const mudarArea = async (a: Area, campos: Partial<Area>) => {
    const { error } = await supabase.from('areas').update(campos).eq('id', a.id)
    if (error) return d.avisar(traduzirErro(error.message), 'erro')
    d.recarregar()
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card">
        <h2 style={{ fontSize: 20, marginBottom: 6 }}>Áreas</h2>
        <p className="sub" style={{ margin: '0 0 12px' }}>
          Ação sem responsável vai para o responsável da área. O canal recebe os avisos da área no Slack.
          {!pode && ' Só o Phi e a Rafa mudam esta tela.'}
        </p>
        <div style={{ overflowX: 'auto' }}>
          <table className="tab-lista">
            <thead><tr><th>Área</th><th>Cobre</th><th>Responsável</th><th>Apoio</th><th>Canal no Slack</th></tr></thead>
            <tbody>
              {d.areas.map((a) => (
                <tr key={a.id}>
                  <td style={{ fontWeight: 600 }}>{a.nome}</td>
                  <td style={{ color: 'var(--suave)', fontSize: 13, maxWidth: 260 }}>{a.cobre}</td>
                  <td>
                    {pode ? (
                      <select aria-label={`Responsável de ${a.nome}`} value={a.responsavel_id ?? ''} onChange={(e) => mudarArea(a, { responsavel_id: e.target.value || null })}>
                        <option value="">Ninguém</option>
                        {d.pessoas.filter((p) => p.ativo).map((p) => <option key={p.id} value={p.id}>{p.apelido}</option>)}
                      </select>
                    ) : d.nome(a.responsavel_id)}
                  </td>
                  <td>
                    <Apoio a={a} pode={pode} mudar={(ids) => mudarArea(a, { apoio_ids: ids })} />
                  </td>
                  <td>
                    {pode ? (
                      <TextoSalvo valor={a.slack_canal ?? ''} rotulo={`Canal de ${a.nome}`} prefixo="#"
                        salvar={(v) => mudarArea(a, { slack_canal: v.replace(/^#/, '').trim() || null })} />
                    ) : a.slack_canal ? `#${a.slack_canal}` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 6 }}>
          <h2 style={{ fontSize: 20 }}>Pessoas</h2>
          {pode && <button className="btn" onClick={() => setPessoaAberta('nova')}>Nova pessoa</button>}
        </div>
        <p className="sub" style={{ margin: '0 0 12px' }}>
          Quem tem login entra com a conta Google. Quem não tem só recebe lembretes no Slack.
        </p>
        <div style={{ overflowX: 'auto' }}>
          <table className="tab-lista">
            <thead><tr><th>Pessoa</th><th>Login</th><th>Slack</th><th>Silêncio</th><th>Recebe</th><th /></tr></thead>
            <tbody>
              {d.pessoas.map((p) => (
                <tr key={p.id} style={{ opacity: p.ativo ? 1 : 0.5 }}>
                  <td><strong>{p.apelido}</strong> <span style={{ color: 'var(--suave)', fontSize: 13 }}>{p.nome !== p.apelido ? p.nome : ''}</span></td>
                  <td style={{ fontSize: 13 }}>{p.papel ? <>{PAPEL[p.papel]}<br /><span style={{ color: 'var(--suave)' }}>{p.email}</span></> : <span style={{ color: 'var(--suave)' }}>Sem login</span>}</td>
                  <td style={{ fontSize: 13 }}>{p.slack_user_id ? 'Ligado' : <span style={{ color: '#B4410C' }}>Falta o ID</span>}</td>
                  <td style={{ fontSize: 13 }}>{p.silencio_inicio.slice(0, 5)}–{p.silencio_fim.slice(0, 5)}</td>
                  <td style={{ fontSize: 13 }}>
                    {[p.recebe_resumo_semana && 'Resumo da semana', p.aprova_todas_sugestoes && 'Aprova todo o inbox'].filter(Boolean).join(' · ') || '—'}
                  </td>
                  <td>{pode && <button className="btn" onClick={() => setPessoaAberta(p)}>Editar</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {pessoaAberta && <EditarPessoa p={pessoaAberta === 'nova' ? null : pessoaAberta} fechar={() => setPessoaAberta(null)} />}
    </div>
  )
}

function Apoio({ a, pode, mudar }: { a: Area; pode: boolean; mudar: (ids: string[]) => void }) {
  const d = useDados()
  const [abrir, setAbrir] = useState(false)
  const nomes = a.apoio_ids.map((id) => d.nome(id)).join(', ') || '—'
  if (!pode) return <span style={{ fontSize: 13 }}>{nomes}</span>
  return (
    <>
      <button className="lnk" style={{ fontSize: 13, fontWeight: 500 }} onClick={() => setAbrir(true)}>{nomes}</button>
      {abrir && (
        <Modal titulo={`Apoio em ${a.nome}`} fechar={() => setAbrir(false)} largura={420}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {d.pessoas.filter((p) => p.ativo && p.id !== a.responsavel_id).map((p) => (
              <label key={p.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
                <input type="checkbox" checked={a.apoio_ids.includes(p.id)}
                  onChange={(e) => mudar(e.target.checked ? [...a.apoio_ids, p.id] : a.apoio_ids.filter((x) => x !== p.id))} />
                {p.apelido}
              </label>
            ))}
          </div>
        </Modal>
      )}
    </>
  )
}

function TextoSalvo({ valor, salvar, rotulo, prefixo }: { valor: string; salvar: (v: string) => void; rotulo: string; prefixo?: string }) {
  const [v, setV] = useState(valor)
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
      {prefixo && <span style={{ color: 'var(--suave)' }}>{prefixo}</span>}
      <input aria-label={rotulo} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== valor && salvar(v)}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} style={{ width: 170 }} />
    </span>
  )
}

function EditarPessoa({ p, fechar }: { p: Pessoa | null; fechar: () => void }) {
  const d = useDados()
  const [f, setF] = useState({
    nome: p?.nome ?? '', apelido: p?.apelido ?? '', slack_user_id: p?.slack_user_id ?? '',
    silencio_inicio: p?.silencio_inicio.slice(0, 5) ?? '19:00', silencio_fim: p?.silencio_fim.slice(0, 5) ?? '08:00',
    recebe_resumo_semana: p?.recebe_resumo_semana ?? false, aprova_todas_sugestoes: p?.aprova_todas_sugestoes ?? false, ativo: p?.ativo ?? true,
  })
  const [login, setLogin] = useState({ email: p?.email ?? '', papel: (p?.papel ?? '') as Papel | '' })
  const [ocupado, setOcupado] = useState(false)
  const mudar = (c: Partial<typeof f>) => setF((x) => ({ ...x, ...c }))
  const souEu = p?.id === d.eu.id

  const salvar = async () => {
    if (!f.nome.trim() || !f.apelido.trim()) return d.avisar('Informe nome e apelido.', 'erro')
    setOcupado(true)
    const campos = { ...f, nome: f.nome.trim(), apelido: f.apelido.trim(), slack_user_id: f.slack_user_id.trim() || null }
    const r = p
      ? await supabase.from('pessoas').update(campos).eq('id', p.id).select('id').single()
      : await supabase.from('pessoas').insert({ ...campos, ordem: d.pessoas.length + 1 }).select('id').single()
    if (r.error) { setOcupado(false); return d.avisar(traduzirErro(r.error.message), 'erro') }
    const id = (r.data as { id: string }).id
    const mudouLogin = login.papel && (login.email.trim().toLowerCase() !== (p?.email ?? '') || login.papel !== p?.papel)
    if (mudouLogin) {
      const { error } = await supabase.rpc('liberar_login', { p_pessoa: id, p_email: login.email, p_papel: login.papel })
      if (error) { setOcupado(false); return d.avisar(traduzirErro(error.message), 'erro') }
    } else if (!login.papel && p?.papel) {
      if (souEu) { setOcupado(false); return d.avisar('Você não pode tirar o seu próprio login.', 'erro') }
      const { error } = await supabase.from('pessoas').update({ papel: null }).eq('id', id)
      if (error) { setOcupado(false); return d.avisar(traduzirErro(error.message), 'erro') }
    }
    setOcupado(false)
    d.avisar(mudouLogin ? `${f.apelido} já pode entrar com ${login.email.trim().toLowerCase()}.` : 'Salvo.')
    d.recarregar()
    fechar()
  }

  return (
    <Modal titulo={p ? `Editar ${p.apelido}` : 'Nova pessoa'} fechar={fechar} largura={560}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="grade2">
          <Campo rotulo="Nome"><input value={f.nome} onChange={(e) => mudar({ nome: e.target.value })} /></Campo>
          <Campo rotulo="Apelido (aparece no sistema)"><input value={f.apelido} onChange={(e) => mudar({ apelido: e.target.value })} /></Campo>
        </div>
        <div className="grade2">
          <Campo rotulo="Login">
            <select value={login.papel} disabled={souEu} onChange={(e) => setLogin((l) => ({ ...l, papel: e.target.value as Papel | '' }))}>
              <option value="">Sem login (só Slack)</option>
              {(Object.keys(PAPEL) as Papel[]).map((k) => <option key={k} value={k}>{PAPEL[k]}</option>)}
            </select>
          </Campo>
          <Campo rotulo="E-mail Google">
            <input type="email" value={login.email} disabled={!login.papel || souEu} onChange={(e) => setLogin((l) => ({ ...l, email: e.target.value }))} placeholder="nome@byutmb.com.br" />
          </Campo>
        </div>
        <div className="grade3">
          <Campo rotulo="ID no Slack"><input value={f.slack_user_id} onChange={(e) => mudar({ slack_user_id: e.target.value })} placeholder="U01ABC…" /></Campo>
          <Campo rotulo="Silêncio a partir de"><input type="time" value={f.silencio_inicio} onChange={(e) => mudar({ silencio_inicio: e.target.value })} /></Campo>
          <Campo rotulo="Até"><input type="time" value={f.silencio_fim} onChange={(e) => mudar({ silencio_fim: e.target.value })} /></Campo>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
          <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={f.recebe_resumo_semana} onChange={(e) => mudar({ recebe_resumo_semana: e.target.checked })} /> Recebe o resumo da semana</label>
          <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={f.aprova_todas_sugestoes} onChange={(e) => mudar({ aprova_todas_sugestoes: e.target.checked })} /> Aprova sugestões de qualquer reunião do inbox</label>
          <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={f.ativo} disabled={souEu} onChange={(e) => mudar({ ativo: e.target.checked })} /> Ativa (pessoa inativa some das listas e não recebe avisos)</label>
        </div>
        <div className="sub" style={{ margin: 0, fontSize: 13 }}>O ID do Slack fica no perfil da pessoa: Ver perfil completo → ⋮ → Copiar ID do membro.</div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn" onClick={fechar}>Cancelar</button>
          <button className="btn pri" disabled={ocupado} onClick={salvar}>Salvar</button>
        </div>
      </div>
    </Modal>
  )
}
