// Datas do PMO são dias (yyyy-mm-dd) no fuso de São Paulo.
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
export const MESES_LONGOS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

export function hoje(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}

function utc(d: string) {
  const [a, m, dia] = d.slice(0, 10).split('-').map(Number)
  return Date.UTC(a, m - 1, dia)
}

export function dias(de: string, ate: string) {
  return Math.round((utc(ate) - utc(de)) / 86400000)
}

export function somar(d: string, n: number) {
  return new Date(utc(d) + n * 86400000).toISOString().slice(0, 10)
}

export function segunda(d: string) {
  const dow = new Date(utc(d)).getUTCDay()
  return somar(d, -((dow + 6) % 7))
}

export function curta(d: string | null | undefined) {
  if (!d) return ''
  const [, m, dia] = d.split('-')
  return `${dia}/${m}`
}

export function mesCurto(d: string) {
  const [, m, dia] = d.split('-')
  return `${Number(dia)} ${MESES[Number(m) - 1]}`
}

export function periodo(ini: string | null, fim: string | null, texto?: string | null) {
  if (!ini) return texto ?? 'sem data'
  if (!fim || fim === ini) return mesCurto(ini)
  if (ini.slice(5, 7) === fim.slice(5, 7)) return `${Number(ini.slice(8))} a ${mesCurto(fim)}`
  return `${mesCurto(ini)} a ${mesCurto(fim)}`
}

export function mesDe(d: string) {
  return Number(d.slice(5, 7)) - 1
}

export function relativo(d: string | null) {
  if (!d) return ''
  const n = dias(hoje(), d)
  if (n === 0) return 'hoje'
  if (n === 1) return 'amanhã'
  if (n === -1) return 'ontem'
  return n > 0 ? `em ${n} dias` : `há ${-n} dias`
}
