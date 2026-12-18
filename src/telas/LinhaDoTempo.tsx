import { useState } from 'react'
import { Gantt, type LinhaGantt } from '../Gantt'
import { STATUS_PROJETO, TIPO, URG, type Urg } from '../lib/cores'
import { aberta, atrasada, useDados } from '../lib/dados'
import { dias, hoje, periodo } from '../lib/datas'
import { ir } from '../lib/rota'
import type { Projeto } from '../lib/tipos'
import { anoDoPlano } from './Painel'

type Modo = 'urgencia' | 'status'
type Zoom = 'ano' | 1 | 2 | 3 | 4

export function LinhaDoTempo() {
  const { projetos, marcos, acoes, nome } = useDados()
  const [modo, setModo] = useState<Modo>('urgencia')
  const [zoom, setZoom] = useState<Zoom>('ano')
  const ref = hoje()
  const ano = anoDoPlano(projetos)

  const de = zoom === 'ano' ? `${ano}-01-01` : `${ano}-${String((zoom - 1) * 3 + 1).padStart(2, '0')}-01`
  const ate = zoom === 'ano' ? `${ano}-12-31` : [`${ano}-03-31`, `${ano}-06-30`, `${ano}-09-30`, `${ano}-12-31`][zoom - 1]

  // Urgente: atrasada ou algo vence em até 7 dias. Em paralelo: em curso ou começa em até 60 dias. Pode esperar: depois disso.
  const urgencia = (p: Projeto): Urg => {
    if (p.status === 'concluido') return 'e'
    const doProj = acoes.filter((a) => a.projeto_id === p.id && aberta(a))
    if (doProj.some((a) => atrasada(a, ref) || a.travada)) return 'u'
    const proximas = [
      ...doProj.map((a) => a.prazo),
      ...marcos.filter((m) => m.projeto_id === p.id && m.status !== 'concluido').map((m) => m.data),
      p.inicio,
    ].filter((d): d is string => !!d && d >= ref)
    if (proximas.some((d) => dias(ref, d) <= 7)) return 'u'
    if (p.inicio && p.inicio <= ref && (p.fim ?? p.inicio) >= ref) return 'p'
    if (proximas.some((d) => dias(ref, d) <= 60)) return 'p'
    return 'e'
  }

  const lista = projetos.filter((p) => p.status !== 'cancelado' && p.inicio && (p.fim ?? p.inicio) >= de && p.inicio <= ate)
  const linhas: LinhaGantt[] = lista.map((p) => {
    const tracejado = STATUS_PROJETO[p.status].tracejado
    const u = URG[urgencia(p)]
    const look = modo === 'urgencia'
      ? { cor: u.cor, bg: tracejado ? u.claro : u.cor }
      : { cor: TIPO[p.tipo].cor, bg: tracejado ? '#fff' : TIPO[p.tipo].cor }
    const abrir = () => ir('projetos', p.codigo ?? p.id)
    return {
      id: p.id,
      nome: (
        <div>
          <button className="lnk" style={{ fontSize: 13 }} onClick={abrir}>{p.nome}</button>
          <div style={{ fontSize: 12, color: '#5B616B' }}>
            {periodo(p.inicio, p.fim)} · {nome(p.dono_id)}
            {modo === 'urgencia' && <span style={{ color: u.fg, fontWeight: 600 }}> · {u.nome}</span>}
          </div>
        </div>
      ),
      barras: [{ ini: p.inicio!, fim: p.fim ?? p.inicio!, ...look, tracejado, titulo: `${p.nome} · ${STATUS_PROJETO[p.status].nome} · ${p.quando_texto ?? periodo(p.inicio, p.fim)}`, onClick: abrir }],
      marcos: marcos.filter((m) => m.projeto_id === p.id && m.data).map((m) => ({ data: m.data!, nome: m.nome })),
    }
  })

  const legenda = modo === 'urgencia'
    ? (Object.keys(URG) as Urg[]).map((k) => ({ nome: URG[k].nome, cor: URG[k].cor }))
    : (Object.keys(TIPO) as (keyof typeof TIPO)[]).map((k) => ({ nome: TIPO[k].nome, cor: TIPO[k].cor }))

  return (
    <div className="card" style={{ padding: '20px 20px 24px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, alignItems: 'center', marginBottom: 16 }}>
        <h2>Linha do tempo {ano}</h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span className="sub">Ver</span>
          {(['ano', 1, 2, 3, 4] as Zoom[]).map((z) => (
            <button key={z} className={`pick ${zoom === z ? 'on' : ''}`} onClick={() => setZoom(z)}>{z === 'ano' ? 'Ano' : `${z}º tri`}</button>
          ))}
          <span className="sub" style={{ marginLeft: 8 }}>Cor por</span>
          <button className={`pick ${modo === 'urgencia' ? 'on' : ''}`} onClick={() => setModo('urgencia')}>Urgência</button>
          <button className={`pick ${modo === 'status' ? 'on' : ''}`} onClick={() => setModo('status')}>Tipo</button>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 13, color: '#3A3F47', margin: '-4px 0 14px' }}>
        {legenda.map((l) => (
          <span key={l.nome}><span style={{ display: 'inline-block', width: 14, height: 10, background: l.cor, borderRadius: 3, verticalAlign: -1 }} /> {l.nome}</span>
        ))}
        <span><span style={{ display: 'inline-block', width: 14, height: 10, border: '2px dashed #5B616B', borderRadius: 3, verticalAlign: -1 }} /> Tracejado: proposta ou a confirmar</span>
        <span><span style={{ display: 'inline-block', width: 9, height: 9, background: '#14181F', transform: 'rotate(45deg)', marginRight: 2 }} /> Marco</span>
        <span><span style={{ display: 'inline-block', width: 2, height: 12, background: '#E8590C', verticalAlign: -2 }} /> Hoje</span>
      </div>
      {linhas.length === 0 ? <div className="vazio">Nenhum projeto com datas nesse período.</div> : <Gantt de={de} ate={ate} linhas={linhas} largura={240} />}
      <p className="sub" style={{ margin: '14px 0 0' }}>
        Urgente: tem ação atrasada ou travada, ou algo vence em até 7 dias. Em paralelo: está em curso ou começa em até 60 dias. Pode esperar: depois disso. Clique num projeto para abrir.
      </p>
    </div>
  )
}
