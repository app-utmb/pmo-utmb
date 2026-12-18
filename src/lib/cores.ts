import type { StatusAcao, StatusProjeto, TipoItem } from './tipos'

export const TIPO: Record<TipoItem, { nome: string; plural: string; cor: string; fg: string }> = {
  evento: { nome: 'Evento', plural: 'Eventos', cor: '#1C8C64', fg: '#13684A' },
  viagem: { nome: 'Viagem', plural: 'Viagens', cor: '#7C4DBA', fg: '#5B2E91' },
  entrega: { nome: 'Entrega', plural: 'Entregas', cor: '#8A9186', fg: '#3A3F47' },
  meta: { nome: 'Meta', plural: 'Metas', cor: '#1E4FD0', fg: '#1A3F9E' },
}

export const STATUS_PROJETO: Record<StatusProjeto, { nome: string; bg: string; fg: string; tracejado: boolean }> = {
  proposta: { nome: 'Proposta', bg: '#EEF0EA', fg: '#5B616B', tracejado: true },
  a_confirmar: { nome: 'A confirmar', bg: '#FFF4D6', fg: '#7A5512', tracejado: true },
  confirmado: { nome: 'Confirmado', bg: '#E7EDFC', fg: '#1A3F9E', tracejado: false },
  concluido: { nome: 'Concluído', bg: '#E3F2E6', fg: '#1F6B33', tracejado: false },
  cancelado: { nome: 'Cancelado', bg: '#F4F5F2', fg: '#8A9186', tracejado: true },
}

export const COLUNAS: StatusAcao[] = ['backlog', 'em_andamento', 'em_aprovacao', 'concluido']
export const STATUS_ACAO: Record<StatusAcao, { nome: string; bg: string; fg: string }> = {
  backlog: { nome: 'Backlog', bg: '#EEF0EA', fg: '#3A3F47' },
  em_andamento: { nome: 'Em andamento', bg: '#E7EDFC', fg: '#1A3F9E' },
  em_aprovacao: { nome: 'Em aprovação', bg: '#F1E8FB', fg: '#5B2E91' },
  concluido: { nome: 'Concluído', bg: '#E3F2E6', fg: '#1F6B33' },
  cancelado: { nome: 'Cancelado', bg: '#F4F5F2', fg: '#8A9186' },
}

export const PRIO: Record<1 | 2 | 3, { nome: string; bg: string; fg: string }> = {
  1: { nome: 'P1', bg: '#FCE8DC', fg: '#9A3A0B' },
  2: { nome: 'P2', bg: '#FFF4D6', fg: '#7A5512' },
  3: { nome: 'P3', bg: '#EEF0EA', fg: '#5B616B' },
}

export const URG = {
  u: { nome: 'Urgente', cor: '#E8590C', claro: '#FCE8DC', fg: '#B4410C' },
  p: { nome: 'Em paralelo', cor: '#1E4FD0', claro: '#E7EDFC', fg: '#1A3F9E' },
  e: { nome: 'Pode esperar', cor: '#9AA196', claro: '#EEF0EA', fg: '#5B616B' },
} as const
export type Urg = keyof typeof URG

export const ALERTA = { bg: '#FCE8DC', fg: '#9A3A0B' }
