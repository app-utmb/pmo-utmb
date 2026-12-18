import { useMemo, useState } from 'react'
import { Chip, ChipStatusProjeto, Kpi, plural } from '../componentes'
import { ALERTA, STATUS_PROJETO, TIPO } from '../lib/cores'
import { aberta, atrasada, useDados } from '../lib/dados'
import { curta, dias, hoje, MESES_LONGOS, mesDe, periodo } from '../lib/datas'
import { ir } from '../lib/rota'
import type { Marco, Projeto, TipoItem } from '../lib/tipos'

export function anoDoPlano(projetos: { inicio: string | null }[]) {
  const anos = projetos.map((p) => p.inicio?.slice(0, 4)).filter(Boolean) as string[]
  const atual = hoje().slice(0, 4)
  if (anos.includes(atual) && Number(hoje().slice(5, 7)) > 1) return Number(atual)
  const futuros = anos.filter((a) => a >= atual).sort()
  return Number(futuros[0] ?? atual)
}

/**
 * Choques de agenda: janelas de viagem (projetos do tipo viagem, de ida a volta) e eventos que a equipe produz
 * (marcos do tipo evento em projetos do tipo evento), com menos de 14 dias entre um e outro e pelo menos uma viagem.
 */
export function choques(projetos: Projeto[], marcos: Marco[]) {
  type Item = { projeto: string; nome: string; ini: string; fim: string; viagem: boolean }
  const vivos = (s: string) => s !== 'cancelado' && s !== 'concluido'
  const tipoProj = new Map(projetos.map((p) => [p.id, p.tipo]))
  const itens: Item[] = [
    ...projetos.filter((p) => p.tipo === 'viagem' && p.inicio && vivos(p.status)).map((p) => ({ projeto: p.id, nome: p.nome, ini: p.inicio!, fim: p.fim ?? p.inicio!, viagem: true })),
    ...marcos.filter((m) => m.tipo === 'evento' && m.data && vivos(m.status) && tipoProj.get(m.projeto_id) === 'evento')
      .map((m) => ({ projeto: m.projeto_id, nome: m.nome, ini: m.data!, fim: m.data_fim ?? m.data!, viagem: false })),
  ].sort((a, b) => a.ini.localeCompare(b.ini))
  const out: { titulo: string; detalhe: string }[] = []
  for (let i = 0; i < itens.length; i++) {
    for (let j = i + 1; j < itens.length; j++) {
      const a = itens[i], b = itens[j]
      const gap = dias(a.fim, b.ini)
      if (gap > 14) continue
      if (a.projeto === b.projeto || (!a.viagem && !b.viagem)) continue
      out.push({
        titulo: gap <= 0 ? `${a.nome} e ${b.nome} se encostam` : `${gap} dias entre ${a.nome} e ${b.nome}`,
        detalhe: `${periodo(a.ini, a.fim)} e ${periodo(b.ini, b.fim)}. Confira quem vai e o orçamento.`,
      })
    }
  }
  return out
}

export function Painel() {
  const { projetos, marcos, acoes, projeto, nome } = useDados()
  const [filtro, setFiltro] = useState<TipoItem | 'todos'>('todos')
  const ref = hoje()
  const ano = anoDoPlano(projetos)

  const ativos = projetos.filter((p) => p.status !== 'cancelado' && (!p.inicio || p.inicio.startsWith(String(ano)) || p.fim?.startsWith(String(ano))))
  const confirmados = ativos.filter((p) => p.status === 'confirmado').length
  const propostas = ativos.filter((p) => p.status === 'proposta' || p.status === 'a_confirmar').length
  const concluidos = ativos.filter((p) => p.status === 'concluido').length
  const abertas = acoes.filter(aberta)
  const em30 = abertas.filter((a) => a.prazo && a.prazo >= ref && dias(ref, a.prazo) <= 30).length
  const atrasadas = abertas.filter((a) => atrasada(a, ref))
  const travadas = abertas.filter((a) => a.travada)
  const nomeProj = (id: string) => projeto(id)?.nome ?? ''

  const resumoProjetos = (lista: typeof acoes) => {
    const ps = [...new Set(lista.map((a) => nomeProj(a.projeto_id)))]
    return ps.length === 0 ? 'nenhuma' : ps.length === 1 ? `todas em ${ps[0]}` : `em ${ps.length} projetos`
  }

  const calendario = useMemo(() => {
    const meses = MESES_LONGOS.map((nome) => ({ nome, itens: [] as Marco[] }))
    for (const m of marcos) {
      if (!m.no_calendario || !m.data || !m.data.startsWith(String(ano)) || m.status === 'cancelado') continue
      if (filtro !== 'todos' && m.tipo !== filtro) continue
      meses[mesDe(m.data)].itens.push(m)
    }
    meses.forEach((mes) => mes.itens.sort((a, b) => a.data!.localeCompare(b.data!)))
    return meses
  }, [marcos, filtro, ano])

  const proximos = marcos
    .filter((m) => m.data && (m.data_fim ?? m.data) >= ref && m.status !== 'concluido' && m.status !== 'cancelado')
    .sort((a, b) => a.data!.localeCompare(b.data!))
    .slice(0, 8)

  const alertas = [
    ...choques(projetos, marcos).map((c) => ({ tipo: 'Choque', ...c })),
    ...travadas.map((a) => ({ tipo: 'Travada', titulo: a.titulo, detalhe: `${nomeProj(a.projeto_id)} · ${a.motivo_travamento ?? 'sem motivo registrado'}` })),
    ...atrasadas
      .sort((a, b) => a.prazo!.localeCompare(b.prazo!))
      .slice(0, 6)
      .map((a) => ({ tipo: 'Atrasada', titulo: a.titulo, detalhe: `${nomeProj(a.projeto_id)} · ${nome(a.responsavel_id)} · prazo ${curta(a.prazo)}` })),
  ]

  const andamento = ativos
    .map((p) => {
      const l = acoes.filter((a) => a.projeto_id === p.id)
      return { p, total: l.length, feito: l.filter((a) => a.status === 'concluido').length }
    })
    .filter((x) => x.total > 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="grade-kpi">
        <Kpi rotulo={`Projetos em ${ano}`} valor={ativos.length} detalhe={`${confirmados} confirmados, ${propostas} em proposta`} />
        <Kpi rotulo="Projetos concluídos" valor={concluidos} cor="#1F6B33" detalhe={concluidos ? 'fechados no ano' : 'nenhum fechado ainda'} />
        <Kpi rotulo="Ações abertas" valor={abertas.length} detalhe={`${em30} vencem nos próximos 30 dias`} />
        <Kpi rotulo="Atrasadas" valor={atrasadas.length} cor={atrasadas.length ? '#B4410C' : undefined} detalhe={resumoProjetos(atrasadas)} />
        <Kpi rotulo="Travadas" valor={travadas.length} cor={travadas.length ? '#B4410C' : undefined} detalhe={travadas[0]?.motivo_travamento ?? 'nada travado'} />
      </div>

      <div className="card">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
          <h2>Calendário macro {ano}</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button className={`pick ${filtro === 'todos' ? 'on' : ''}`} onClick={() => setFiltro('todos')}>
              <span className="ponto" style={{ background: '#14181F' }} />Todos
            </button>
            {(Object.keys(TIPO) as TipoItem[]).map((t) => (
              <button key={t} className={`pick ${filtro === t ? 'on' : ''}`} onClick={() => setFiltro(t)}>
                <span className="ponto" style={{ background: TIPO[t].cor }} />{TIPO[t].plural}
              </button>
            ))}
          </div>
        </div>
        <div className="cal">
          {calendario.map((mes) => (
            <div key={mes.nome} className="cal-mes">
              <div className="lbl" style={{ marginBottom: 6 }}>{mes.nome}</div>
              {mes.itens.map((m) => (
                <div key={m.id} className="cal-item" style={{ borderLeftColor: TIPO[m.tipo].cor }} onClick={() => ir('projetos', projeto(m.projeto_id)?.codigo ?? m.projeto_id)}>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', color: TIPO[m.tipo].fg }}>{TIPO[m.tipo].nome}</div>
                  <div className="nome" style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3, marginTop: 2 }}>{m.nome}</div>
                  <div style={{ fontSize: 12, color: '#5B616B', margin: '2px 0 4px' }}>
                    {m.data_texto && !m.data_do_comercial ? m.data_texto : periodo(m.data, m.data_fim)}
                    {m.data_do_comercial && <span title="Data vem do sistema comercial"> · comercial</span>}
                  </div>
                  {m.observacao && <div style={{ fontSize: 12, color: '#3A3F47', margin: '0 0 4px', lineHeight: 1.35 }}>{m.observacao}</div>}
                  <ChipStatusProjeto s={m.status} />
                </div>
              ))}
            </div>
          ))}
        </div>
        <p className="sub" style={{ margin: '12px 0 0', lineHeight: 1.5 }}>
          Evento é o que a equipe produz ou apresenta. Viagem é ida da equipe a outra prova. Entrega é trabalho com prazo. Meta é o alvo do comercial.
          Datas marcadas como “comercial” vêm do sistema comercial: mudou lá, muda aqui.
        </p>
      </div>

      <div className="flex">
        <div className="card" style={{ flex: '999 1 560px' }}>
          <h2>Próximos marcos</h2>
          <div style={{ marginTop: 8 }}>
            {proximos.length === 0 && <div className="vazio">Nenhum marco pela frente.</div>}
            {proximos.map((m) => (
              <div key={m.id} className="row">
                <div style={{ width: 64, fontWeight: 700, fontSize: 15 }}>{curta(m.data)}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <button className="lnk" onClick={() => ir('projetos', projeto(m.projeto_id)?.codigo ?? m.projeto_id)}>{m.nome}</button>
                  <div className="sub">{nomeProj(m.projeto_id)} · {nome(m.responsavel_id ?? projeto(m.projeto_id)?.dono_id)}{m.critico ? ' · crítico' : ''}</div>
                </div>
                <Chip bg={TIPO[m.tipo].cor + '1A'} fg={TIPO[m.tipo].fg}>{TIPO[m.tipo].nome}</Chip>
                <Chip {...STATUS_PROJETO[m.status]}>{STATUS_PROJETO[m.status].nome}</Chip>
              </div>
            ))}
          </div>
        </div>
        <div style={{ flex: '1 1 360px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card">
            <h2 style={{ marginBottom: 8 }}>Precisa de atenção</h2>
            {alertas.length === 0 && <div className="vazio">Nada atrasado, travado ou em choque.</div>}
            {alertas.map((a, i) => (
              <div key={i} className="row" style={{ alignItems: 'flex-start' }}>
                <span style={{ flex: 'none' }}><Chip {...ALERTA}>{a.tipo}</Chip></span>
                <div style={{ fontSize: 14, lineHeight: 1.4 }}><strong>{a.titulo}</strong><br /><span style={{ color: '#5B616B' }}>{a.detalhe}</span></div>
              </div>
            ))}
          </div>
          <div className="card">
            <h2 style={{ marginBottom: 8 }}>Andamento por projeto</h2>
            {andamento.length === 0 && <div className="vazio">Nenhum projeto com ações ainda.</div>}
            {andamento.map(({ p, total, feito }) => (
              <div key={p.id} style={{ padding: '8px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, gap: 8 }}>
                  <button className="lnk" onClick={() => ir('projetos', p.codigo ?? p.id)}>{p.nome}</button>
                  <span style={{ color: '#5B616B', whiteSpace: 'nowrap' }}>{feito} de {plural(total, 'ação', 'ações')}</span>
                </div>
                <div className="barra"><div style={{ width: `${(feito / total) * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
