import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ok, supabase } from './supabase'
import type { Acao, Area, Dependencia, Entrada, Marco, Pessoa, Projeto } from './tipos'
import { dias, hoje } from './datas'

interface Dados {
  eu: Pessoa
  veComercial: boolean
  pessoas: Pessoa[]
  areas: Area[]
  projetos: Projeto[]
  marcos: Marco[]
  acoes: Acao[]
  dependencias: Dependencia[]
  carregando: boolean
  erro: string | null
  recarregar: () => Promise<void>
  /** Mostra uma mensagem curta no rodapé. */
  avisar: (texto: string, tipo?: 'ok' | 'erro') => void
  aviso: { texto: string; tipo: 'ok' | 'erro' } | null
  // atalhos
  pessoa: (id: string | null | undefined) => Pessoa | undefined
  projeto: (id: string | null | undefined) => Projeto | undefined
  area: (id: string | null | undefined) => Area | undefined
  nome: (id: string | null | undefined) => string
  eGestor: boolean
  podeEditarAcao: (a: Acao) => boolean
  podeCriarAcao: (projetoId: string, areaId?: string | null) => boolean
  podeEditarProjeto: (p: Projeto) => boolean
}

const Ctx = createContext<Dados | null>(null)

export function useDados() {
  const d = useContext(Ctx)
  if (!d) throw new Error('useDados fora do provedor')
  return d
}

export function ProvedorDados({ entrada, children }: { entrada: Entrada; children: ReactNode }) {
  const eu = entrada.pessoa!
  const [pessoas, setPessoas] = useState<Pessoa[]>([])
  const [areas, setAreas] = useState<Area[]>([])
  const [projetos, setProjetos] = useState<Projeto[]>([])
  const [marcosTodos, setMarcos] = useState<Marco[]>([])
  const [acoesTodas, setAcoes] = useState<Acao[]>([])
  const [dependencias, setDependencias] = useState<Dependencia[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<Dados['aviso']>(null)

  const recarregar = useCallback(async () => {
    try {
      const [p, a, pr, m, ac, d] = await Promise.all([
        supabase.from('pessoas').select('*').order('ordem'),
        supabase.from('areas').select('*').order('ordem'),
        supabase.from('projetos').select('*').order('ordem'),
        supabase.from('v_marcos').select('*').order('ordem'),
        supabase.from('acoes').select('*').neq('status', 'cancelado').order('ordem'),
        supabase.from('dependencias').select('acao_id, depende_de_id'),
      ])
      setPessoas(ok(p) as Pessoa[])
      setAreas(ok(a) as Area[])
      setProjetos(ok(pr) as Projeto[])
      setMarcos(ok(m) as Marco[])
      setAcoes(ok(ac) as Acao[])
      setDependencias(ok(d) as Dependencia[])
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    recarregar()
    const foco = () => document.visibilityState === 'visible' && recarregar()
    document.addEventListener('visibilitychange', foco)
    const t = window.setInterval(recarregar, 120_000)
    return () => {
      document.removeEventListener('visibilitychange', foco)
      window.clearInterval(t)
    }
  }, [recarregar])

  const avisar = useCallback((texto: string, tipo: 'ok' | 'erro' = 'ok') => {
    setAviso({ texto, tipo })
    window.setTimeout(() => setAviso((v) => (v?.texto === texto ? null : v)), tipo === 'erro' ? 7000 : 3500)
  }, [])

  const valor = useMemo<Dados>(() => {
    const porId = <T extends { id: string }>(l: T[]) => {
      const m = new Map(l.map((x) => [x.id, x]))
      return (id: string | null | undefined) => (id ? m.get(id) : undefined)
    }
    const pessoa = porId(pessoas)
    const projeto = porId(projetos)
    const area = porId(areas)
    const eGestor = eu.papel === 'gestor'
    // Projeto cancelado leva junto as ações e os marcos: ficam guardados no banco e voltam se ele for reativado.
    const cancelados = new Set(projetos.filter((x) => x.status === 'cancelado').map((x) => x.id))
    const acoes = acoesTodas.filter((a) => !cancelados.has(a.projeto_id))
    const marcos = marcosTodos.filter((m) => !cancelados.has(m.projeto_id))
    const areaFin = areas.find((x) => x.nome === 'Financeiro')?.id
    const eDono = (projetoId: string) => projeto(projetoId)?.dono_id === eu.id
    const podeEditarAcao = (a: Acao) =>
      eGestor ||
      eDono(a.projeto_id) ||
      a.responsavel_id === eu.id ||
      a.apoio_ids.includes(eu.id) ||
      area(a.area_id)?.responsavel_id === eu.id ||
      (eu.papel === 'financeiro' && a.area_id === areaFin)
    const participa = (projetoId: string) =>
      eDono(projetoId) ||
      acoes.some((a) => a.projeto_id === projetoId && (a.responsavel_id === eu.id || a.apoio_ids.includes(eu.id) || area(a.area_id)?.responsavel_id === eu.id))
    return {
      eu, veComercial: Boolean(entrada.ve_comercial), pessoas, areas, projetos, marcos, acoes, dependencias,
      carregando, erro, recarregar, avisar, aviso, pessoa, projeto, area,
      nome: (id) => pessoa(id)?.apelido ?? 'Sem responsável',
      eGestor,
      podeEditarAcao,
      podeCriarAcao: (projetoId, areaId) => eGestor || participa(projetoId) || (eu.papel === 'financeiro' && areaId === areaFin),
      podeEditarProjeto: (p) => eGestor || p.dono_id === eu.id,
    }
  }, [eu, entrada.ve_comercial, pessoas, areas, projetos, marcosTodos, acoesTodas, dependencias, carregando, erro, recarregar, avisar, aviso])

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>
}

// ---------- regras de leitura usadas em várias telas ----------

export function atrasada(a: Acao, ref = hoje()) {
  return a.status !== 'concluido' && a.status !== 'cancelado' && !!a.prazo && a.prazo < ref
}

export function aberta(a: Acao) {
  return a.status !== 'concluido' && a.status !== 'cancelado'
}

/** Situação da ação para cor: concluída, atrasada, vence nesta semana, no prazo. */
export function situacao(a: Acao, ref = hoje()) {
  if (a.status === 'concluido') return 'feito' as const
  if (atrasada(a, ref)) return 'late' as const
  if (a.prazo && dias(ref, a.prazo) <= 7) return 'sem' as const
  return 'fut' as const
}

export const SITU = {
  feito: { nome: 'Concluída', cor: '#3E9B57' },
  late: { nome: 'Atrasada', cor: '#E8590C' },
  sem: { nome: 'Vence em 7 dias', cor: '#1E4FD0' },
  fut: { nome: 'No prazo', cor: '#9AA196' },
}

/** Mudança de ação com aviso de erro legível. */
export async function salvarAcao(id: string, campos: Partial<Acao>) {
  const r = await supabase.from('acoes').update(campos).eq('id', id).select('id')
  if (r.error) throw new Error(r.error.message)
  if (!r.data?.length) throw new Error('Você não tem permissão para mudar essa ação.')
}
