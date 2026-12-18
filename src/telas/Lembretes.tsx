import { useCallback, useEffect, useState } from 'react'
import { Campo } from '../componentes'
import { useDados } from '../lib/dados'
import { supabase, traduzirErro } from '../lib/supabase'

interface Regra { chave: string; nome: string; para: string; quando: string; destino: string; hora: string | null; ativa: boolean; ordem: number }
interface Config { chave: string; valor: string; descricao: string | null }
interface Saida { regra: string; para: string; texto: string; resultado: string }
const MOTIVO: Record<string, string> = {
  silencio: 'não sai agora: horário de silêncio', sem_slack: 'pessoa sem Slack', inativo: 'pessoa inativa',
  canal_nao_achado: 'canal não encontrado (convide o bot)', erro: 'erro no Slack',
}
interface Envio { id: number; regra: string; canal: string; resultado: string; texto: string | null; enviado_em: string }

export function Lembretes() {
  const d = useDados()
  const pode = d.eGestor
  const [regras, setRegras] = useState<Regra[]>([])
  const [config, setConfig] = useState<Config[]>([])
  const [envios, setEnvios] = useState<Envio[]>([])
  const [teste, setTeste] = useState<Saida[] | null>(null)
  const [testando, setTestando] = useState(false)

  const carregar = useCallback(async () => {
    const [r, c, e] = await Promise.all([
      supabase.from('regras_lembrete').select('*').order('ordem'),
      supabase.from('config').select('*').order('chave'),
      supabase.from('lembretes_enviados').select('id, regra, canal, resultado, texto, enviado_em').order('enviado_em', { ascending: false }).limit(30),
    ])
    const erro = r.error ?? c.error ?? e.error
    if (erro) return d.avisar(traduzirErro(erro.message), 'erro')
    setRegras(r.data as Regra[])
    setConfig(c.data as Config[])
    setEnvios(e.data as Envio[])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { carregar() }, [carregar])

  const mudarRegra = async (g: Regra, campos: Partial<Regra>) => {
    setRegras((l) => l.map((x) => (x.chave === g.chave ? { ...x, ...campos } : x)))
    const { error } = await supabase.from('regras_lembrete').update(campos).eq('chave', g.chave)
    if (error) { d.avisar(traduzirErro(error.message), 'erro'); carregar() }
  }
  const mudarConfig = async (chave: string, valor: string) => {
    const { error } = await supabase.from('config').update({ valor }).eq('chave', chave)
    if (error) return d.avisar(traduzirErro(error.message), 'erro')
    d.avisar('Salvo.')
    carregar()
  }
  const testar = async () => {
    setTestando(true)
    const { data, error } = await supabase.functions.invoke('pmo-lembretes', { body: { modo: 'testar' } })
    setTestando(false)
    if (error || data?.erro) return d.avisar(data?.erro ?? error!.message, 'erro')
    setTeste((data?.saidas ?? []) as Saida[])
  }

  const valor = (chave: string) => config.find((c) => c.chave === chave)?.valor ?? ''
  const nomeRegra = (chave: string) => regras.find((r) => r.chave === chave)?.nome ?? chave

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ fontSize: 20, marginBottom: 6 }}>Lembretes no Slack</h2>
            <p className="sub" style={{ margin: 0, maxWidth: 640 }}>
              Os avisos saem em dias úteis, fora do horário de silêncio de cada pessoa, no máximo um por ação por dia.
              {!pode && ' Só o Phi e a Rafa mudam esta tela.'}
            </p>
          </div>
          {pode && <button className="btn pri" disabled={testando} onClick={testar}>{testando ? 'Testando…' : 'Testar agora'}</button>}
        </div>

        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table className="tab-lista">
            <thead><tr><th>Ligado</th><th>Aviso</th><th>Para</th><th>Quando</th><th>Onde</th><th>Hora</th></tr></thead>
            <tbody>
              {regras.map((g) => (
                <tr key={g.chave} style={{ opacity: g.ativa ? 1 : 0.55 }}>
                  <td><input type="checkbox" aria-label={`Ligar ${g.nome}`} checked={g.ativa} disabled={!pode} onChange={(e) => mudarRegra(g, { ativa: e.target.checked })} /></td>
                  <td style={{ fontWeight: 600 }}>{g.nome}</td>
                  <td style={{ fontSize: 13 }}>{g.para}</td>
                  <td style={{ fontSize: 13, color: 'var(--suave)', maxWidth: 280 }}>{g.quando}</td>
                  <td style={{ fontSize: 13 }}>{g.destino}</td>
                  <td>
                    {g.hora !== null && (pode
                      ? <input type="time" aria-label={`Hora de ${g.nome}`} value={g.hora.slice(0, 5)} step={900}
                          onChange={(e) => e.target.value && mudarRegra(g, { hora: e.target.value })} />
                      : g.hora.slice(0, 5))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {teste && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <div className="lbl">O que sairia agora · {teste.length}</div>
            <button className="btn" onClick={() => setTeste(null)}>Fechar</button>
          </div>
          {teste.length === 0 && <div className="vazio">Nada a avisar neste momento.</div>}
          {teste.map((s, i) => (
            <div key={i} style={{ borderTop: '1px solid var(--linha2)', padding: '8px 0', fontSize: 14 }}>
              <div style={{ fontSize: 12, color: 'var(--suave)', marginBottom: 2 }}>{nomeRegra(s.regra)} · {s.para}{s.resultado !== 'enviado' && <span style={{ color: '#B4410C' }}> · {MOTIVO[s.resultado] ?? s.resultado}</span>}</div>
              <div style={{ whiteSpace: 'pre-wrap' }}>{s.texto}</div>
            </div>
          ))}
        </div>
      )}

      <div className="grade2">
        <div className="card">
          <div className="lbl" style={{ marginBottom: 10 }}>Ajustes</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Campo rotulo="Canal central (sem #)">
              <ConfigTexto valor={valor('canal_central')} pode={pode} salvar={(v) => mudarConfig('canal_central', v.replace(/^#/, '').trim())} />
            </Campo>
            <Campo rotulo="Inbox lê reuniões a partir de">
              <ConfigTexto tipo="date" valor={valor('inbox_desde')} pode={pode} salvar={(v) => v && mudarConfig('inbox_desde', v)} />
            </Campo>
            <div className="sub" style={{ margin: 0, fontSize: 13 }}>Horário de silêncio e ID do Slack de cada pessoa ficam em Áreas e pessoas.</div>
          </div>
        </div>
        <div className="card">
          <div className="lbl" style={{ marginBottom: 10 }}>Últimos envios</div>
          {envios.length === 0 && <div className="vazio">Nada enviado ainda.</div>}
          {envios.map((e) => (
            <div key={e.id} style={{ borderTop: '1px solid var(--linha2)', padding: '6px 0', fontSize: 13 }}>
              <span style={{ color: 'var(--suave)' }}>{new Date(e.enviado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
              {' · '}{nomeRegra(e.regra)} · {e.canal}
              {e.resultado !== 'enviado' && <span style={{ color: '#B4410C' }}> · {MOTIVO[e.resultado] ?? e.resultado}</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function ConfigTexto({ valor, salvar, pode, tipo }: { valor: string; salvar: (v: string) => void; pode: boolean; tipo?: string }) {
  const [v, setV] = useState(valor)
  useEffect(() => setV(valor), [valor])
  return <input type={tipo ?? 'text'} value={v} disabled={!pode} onChange={(e) => setV(e.target.value)} onBlur={() => v !== valor && salvar(v)}
    onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
}
