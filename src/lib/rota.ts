import { useEffect, useState } from 'react'

/** Rota simples por hash: #/aba/param */
function ler() {
  const [, aba = 'painel', param = ''] = window.location.hash.split('/')
  return { aba, param: decodeURIComponent(param) }
}

export function useRota() {
  const [rota, setRota] = useState(ler)
  useEffect(() => {
    const f = () => setRota(ler())
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return rota
}

export function ir(aba: string, param?: string) {
  window.location.hash = `/${aba}${param ? '/' + encodeURIComponent(param) : ''}`
  window.scrollTo({ top: 0 })
}
