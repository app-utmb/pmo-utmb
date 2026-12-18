import { useCallback, useEffect, useState } from 'react'
import { CartaoAcao } from '../CartaoAcao'
import { Chip, ChipPrio, ChipStatusAcao } from '../componentes'
import { STATUS_ACAO } from '../lib/cores'
import { salvarAcao, useDados } from '../lib/dados'
import { curta, hoje, relativo, segunda, somar } from '../lib/datas'
import { supabase } from '../lib/supabase'
import type { StatusAcao } from '../lib/tipos'

interface Item {
  origem: 'pmo' | 'comercial'; id: string; titulo: string; projeto: string; projeto_id: string | null; prazo: string | null
  status: string; prioridade: number | null; travada: boolean; situacao: 'atrasada' | 'semana' | 'destrava' | 'depois'; destrava: number
}

const GRUPOS = [
  { k: 'atrasada', nome: 'Atrasadas', cor: '#B4410C', vazio: 'Nada atrasado.' },
  { k: 'semana', nome: 'Vencem nos próximos 7 dias', cor: '#1A3F9E', vazio: 'Nada vence nesta semana.' },
  { k: 'destrava', nome: 'Destravam o trabalho de outra pessoa', cor: '#5B2E91', vazio: 'Nenhuma ação sua segura outra.' },
] as const

const COMERCIAL = (import.meta.env.VITE_COMERCIAL_URL as string | undefined) ?? ''

export function MinhaSemana() {
  const d = useDados()
  const [pessoa, setPessoa] = useState(d.eu.id)
  const [itens, setItens] = useState<Item[] | null>(null)
  const [aberto, setAberto] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    const r = await supabase.rpc('minha_semana', { p_pessoa: pessoa })
    if (r.error) { d.avisar(r.error.message, 'erro'); setItens([]) } else setItens(r.data as Item[])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pessoa])
  useEffect(() => { carregar() }, [carregar, d.acoes])

  const avancar = async (id: string, status: StatusAcao) => {
    try { await salvarAcao(id, { status }); await d.recarregar() } catch (e) { d.avisar((e as Error).message, 'erro') }
  }
  const ref = hoje()
  const quem = d.pessoa(pessoa)
  const fimSemana = somar(segunda(ref), 6)
  const feitasSemana = d.acoes.filter((a) => a.status === 'concluido' && a.responsavel_id === pessoa && a.concluida_em && a.concluida_em.slice(0, 10) >= segunda(ref)).length
  const emAprovacao = d.acoes.filter((a) => a.status === 'em_aprovacao' && a.responsavel_id === pessoa)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 22 }}>{pessoa === d.eu.id ? 'Minha semana' : `Semana de ${quem?.apelido}`}</h2>
          <div className="sub">{curta(segunda(ref))} a {curta(fimSemana)} · {feitasSemana} concluídas nesta semana</div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {d.pessoas.filter((p) => p.ativo).map((p) => (
            <button key={p.id} className={`pick ${p.id === pessoa ? 'on' : ''}`} onClick={() => setPessoa(p.id)}>{p.apelido}</button>
          ))}
        </div>
      </div>

      {emAprovacao.length > 0 && (
        <div className="card" style={{ borderColor: '#D9C6F2', background: '#FBF8FE' }}>
          <h2 style={{ color: '#5B2E91' }}>Esperando aprovação · {emAprovacao.length}</h2>
          <div className="sub" style={{ marginTop: 4 }}>Quando a aprovação sair, mova para Concluído.</div>
          {emAprovacao.map((a) => (
            <div key={a.id} className="row">
              <div style={{ flex: 1 }}><button className="lnk" onClick={() => setAberto(a.id)}>{a.titulo}</button><div className="sub">{d.projeto(a.projeto_id)?.nome}</div></div>
              {d.podeEditarAcao(a) && <button className="btn" onClick={() => avancar(a.id, 'concluido')}>Aprovado, concluir</button>}
            </div>
          ))}
        </div>
      )}

      {itens === null ? <div className="card vazio">Carregando…</div> : GRUPOS.map((g) => {
        const l = itens.filter((i) => i.situacao === g.k)
        return (
          <div key={g.k} className="card">
            <h2 style={{ color: g.cor }}>{g.nome} <span className="sub" style={{ fontWeight: 400 }}>· {l.length}</span></h2>
            {l.length === 0 && <div className="vazio">{g.vazio}</div>}
            {l.map((i) => (
              <div key={i.origem + i.id} className="row">
                <div style={{ flex: 1, minWidth: 0 }}>
                  {i.origem === 'pmo'
                    ? <button className="lnk" onClick={() => setAberto(i.id)}>{i.titulo}</button>
                    : COMERCIAL ? <a href={`${COMERCIAL}/tarefas?id=${i.id}`} target="_blank" rel="noreferrer" style={{ fontWeight: 600, fontSize: 14 }}>{i.titulo}</a> : <strong style={{ fontSize: 14 }}>{i.titulo}</strong>}
                  <div className="sub">
                    {i.projeto}{i.prazo ? ` · prazo ${curta(i.prazo)} (${relativo(i.prazo)})` : ''}
                    {i.destrava > 0 && ` · libera ${i.destrava} ${i.destrava === 1 ? 'ação' : 'ações'}`}
                    {i.travada && <span className="trava"> · travada</span>}
                  </div>
                </div>
                {i.origem === 'comercial' ? <Chip bg="#F3EAD7" fg="#7A5512">Comercial</Chip> : <>
                  {i.prioridade && <ChipPrio p={i.prioridade as 1 | 2 | 3} />}
                  <ChipStatusAcao s={i.status as StatusAcao} />
                  {i.status === 'backlog' && pessoa === d.eu.id && <button className="btn" onClick={() => avancar(i.id, 'em_andamento')}>Começar</button>}
                  {i.status === 'em_andamento' && pessoa === d.eu.id && <button className="btn" onClick={() => avancar(i.id, 'em_aprovacao')}>{STATUS_ACAO.em_aprovacao.nome}</button>}
                </>}
              </div>
            ))}
          </div>
        )
      })}
      <p className="sub" style={{ margin: 0 }}>As pendências do comercial aparecem aqui para quem também usa o sistema comercial. O resumo das 9h no Slack traz a mesma lista.</p>
      {aberto && <CartaoAcao id={aberto} fechar={() => setAberto(null)} />}
    </div>
  )
}
