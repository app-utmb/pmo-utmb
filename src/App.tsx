import { useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { ProvedorDados, useDados } from './lib/dados'
import { configurado, entrarComGoogle, sair, supabase } from './lib/supabase'
import { ir, useRota } from './lib/rota'
import type { Entrada } from './lib/tipos'
import { CartaoAcao } from './CartaoAcao'
import { Painel } from './telas/Painel'
import { LinhaDoTempo } from './telas/LinhaDoTempo'
import { Projetos } from './telas/Projetos'
import { Quadro } from './telas/Quadro'
import { Lista } from './telas/Lista'
import { MinhaSemana } from './telas/MinhaSemana'
import { Templates } from './telas/Templates'
import { Inbox, useInboxPendentes } from './telas/Inbox'
import { AreasPessoas } from './telas/AreasPessoas'
import { Lembretes } from './telas/Lembretes'

export function App() {
  const [sessao, setSessao] = useState<Session | null | undefined>(undefined)
  const [entrada, setEntrada] = useState<Entrada | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    if (!configurado) return
    supabase.auth.getSession().then(({ data }) => setSessao(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSessao(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const usuario = sessao?.user.id
  useEffect(() => {
    if (!usuario) { setEntrada(null); return }
    supabase.rpc('entrar').then(({ data, error }) => {
      if (error) setErro(error.message.includes('schema') ? 'O schema pmo ainda não está exposto na API do Supabase.' : error.message)
      else setEntrada(data as Entrada)
    })
  }, [usuario])

  if (!configurado) return <Tela titulo="Falta configurar">Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja .env.example).</Tela>
  if (sessao === undefined) return <Tela titulo="Carregando…" />
  if (!sessao) {
    return (
      <Tela titulo="Planejamento 2027">
        <p className="sub" style={{ margin: '0 0 16px' }}>Entre com a sua conta Google da UTMB Brasil.</p>
        <button className="btn pri" onClick={entrarComGoogle}>Entrar com Google</button>
      </Tela>
    )
  }
  if (erro) return <Tela titulo="Não deu para entrar">{erro}<Sair /></Tela>
  if (!entrada) return <Tela titulo="Carregando…" />
  if (!entrada.acesso) {
    return (
      <Tela titulo="Sem acesso ao Planejamento">
        <p className="sub" style={{ margin: '0 0 16px' }}>{entrada.motivo ?? 'Peça ao Phi ou à Rafa para liberar o seu e-mail.'} ({sessao.user.email})</p>
        <Sair />
      </Tela>
    )
  }
  return (
    <ProvedorDados entrada={entrada}>
      <Casca />
    </ProvedorDados>
  )
}

function Tela({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="centro">
      <div className="card" style={{ maxWidth: 440, width: '100%', padding: 28 }}>
        <div className="lbl" style={{ marginBottom: 6 }}>UTMB Brasil · Planejamento</div>
        <h1 style={{ fontSize: 24, marginBottom: 12 }}>{titulo}</h1>
        {children}
      </div>
    </div>
  )
}

function Sair() {
  return <div style={{ marginTop: 16 }}><button className="btn" onClick={sair}>Sair</button></div>
}

interface Aba { id: string; nome: string; tela: (param: string) => ReactNode; so?: 'gestor'; contador?: number }

function Casca() {
  const d = useDados()
  const { aba, param } = useRota()
  const pendentes = useInboxPendentes()
  const todas: Aba[] = [
    { id: 'painel', nome: 'Painel do ano', tela: () => <Painel /> },
    { id: 'linha', nome: 'Linha do tempo', tela: () => <LinhaDoTempo /> },
    { id: 'quadro', nome: 'Quadro', tela: () => <Quadro /> },
    { id: 'lista', nome: 'Lista', tela: () => <Lista /> },
    { id: 'projetos', nome: 'Projetos', tela: (p) => <Projetos param={p} /> },
    { id: 'semana', nome: 'Minha semana', tela: () => <MinhaSemana /> },
    { id: 'inbox', nome: 'Inbox de reuniões', tela: () => <Inbox />, contador: pendentes },
    { id: 'templates', nome: 'Templates', tela: () => <Templates /> },
    { id: 'areas', nome: 'Áreas e pessoas', tela: () => <AreasPessoas /> },
    { id: 'lembretes', nome: 'Lembretes', tela: () => <Lembretes /> },
  ]
  const abas = todas.filter((a) => !a.so || d.eGestor)
  // #/acao/<id>: link dos avisos no Slack. Abre o cartão por cima do Quadro.
  const acaoDoLink = aba === 'acao' ? param : null
  const atual = abas.find((a) => a.id === (acaoDoLink ? 'quadro' : aba)) ?? abas[0]

  return (
    <div className="pagina">
      <div className="topo">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="lbl">Sistema UTMB Brasil · Planejamento</div>
          <h1 style={{ fontSize: 32, lineHeight: 1.15 }}>Plano 2027</h1>
          <p className="sub" style={{ margin: 0 }}>
            Olá, {d.eu.apelido}. {d.carregando ? 'Carregando…' : d.erro ? <span style={{ color: '#B4410C' }}>{d.erro}</span> : 'Datas marcadas como proposta ainda não estão confirmadas.'}
            {' '}<button className="lnk" style={{ fontSize: 13, color: '#5B616B', fontWeight: 500 }} onClick={sair}>Sair</button>
          </p>
        </div>
        <nav className="abas">
          {abas.map((a) => (
            <a key={a.id} href={`#/${a.id}`} className={`tab ${a.id === atual.id ? 'on' : ''}`} onClick={(e) => { e.preventDefault(); ir(a.id) }}>
              {a.nome}{a.contador ? <span className="n">{a.contador}</span> : null}
            </a>
          ))}
        </nav>
      </div>
      {!d.carregando && atual.tela(acaoDoLink ? '' : param)}
      {!d.carregando && acaoDoLink && <CartaoAcao id={acaoDoLink} fechar={() => ir('quadro')} />}
      {d.aviso && <div className="aviso" role="status" style={{ background: d.aviso.tipo === 'erro' ? '#B4410C' : '#14181F' }}>{d.aviso.texto}</div>}
    </div>
  )
}
