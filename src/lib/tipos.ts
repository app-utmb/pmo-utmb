export type Papel = 'gestor' | 'equipe' | 'financeiro'
export type TipoItem = 'evento' | 'viagem' | 'entrega' | 'meta'
export type StatusProjeto = 'proposta' | 'a_confirmar' | 'confirmado' | 'concluido' | 'cancelado'
export type StatusAcao = 'backlog' | 'em_andamento' | 'em_aprovacao' | 'concluido' | 'cancelado'
export type Modelo = 'prova_propria' | 'evento_teste' | 'ativacao' | 'viagem_utmb' | 'reconhecimento' | 'lancamento' | 'outro'

export interface Pessoa {
  id: string; nome: string; apelido: string; email: string | null; profile_id: string | null
  papel: Papel | null; aprova_todas_sugestoes: boolean; recebe_resumo_semana: boolean
  slack_user_id: string | null; silencio_inicio: string; silencio_fim: string; ativo: boolean; ordem: number
}
export interface Area {
  id: string; nome: string; cobre: string | null; responsavel_id: string | null; apoio_ids: string[]
  slack_canal: string | null; ordem: number
}
export interface Projeto {
  id: string; codigo: string | null; nome: string; tipo: TipoItem; modelo: Modelo | null
  edition_id: string | null; event_id: string | null; inicio: string | null; fim: string | null
  quando_texto: string | null; local: string | null; status: StatusProjeto; dono_id: string | null
  slack_canal: string | null; cor: string | null; descricao: string | null; data_ancora: string | null; ordem: number
}
export interface Marco {
  id: string; projeto_id: string; nome: string; tipo: TipoItem; data: string | null; data_fim: string | null
  data_texto: string | null; event_id: string | null; edition_meta: string | null; status: StatusProjeto
  critico: boolean; no_calendario: boolean; responsavel_id: string | null; observacao: string | null
  ordem: number; data_do_comercial: boolean
}
export interface Acao {
  id: string; projeto_id: string; marco_id: string | null; area_id: string | null; titulo: string
  descricao: string | null; responsavel_id: string | null; apoio_ids: string[]; inicio: string | null
  prazo: string | null; status: StatusAcao; travada: boolean; motivo_travamento: string | null
  travada_em: string | null; prioridade: 1 | 2 | 3; link: string | null; valor_previsto: number | null
  valor_real: number | null; origem: 'manual' | 'template' | 'reuniao' | 'slack'; concluida_em: string | null
  ordem: number; criado_em: string; template_item_id: string | null
}
export type CategoriaItem = 'camisetas' | 'trofeus' | 'kit' | 'brindes' | 'alimentacao' | 'ativacoes' | 'estrutura' | 'percurso' | 'comunicacao' | 'outros'
export type SituacaoItem = 'definido' | 'a_definir' | 'nao_tera'
export interface ItemEvento {
  id: string; projeto_id: string; categoria: CategoriaItem; nome: string; quantidade: number | null; situacao: SituacaoItem
  responsavel_id: string | null; observacao: string | null; acao_id: string | null; ordem: number
}
export interface Dependencia { acao_id: string; depende_de_id: string }

export interface Entrada {
  acesso: boolean
  motivo?: string
  pessoa?: Pessoa
  ve_comercial?: boolean
}
