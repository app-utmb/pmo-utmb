import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const chave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const configurado = Boolean(url && chave)

// Tudo do PMO mora no schema pmo; o que é do comercial usa supabase.schema('public').
export const supabase = createClient(url ?? 'http://localhost', chave ?? 'sem-chave', {
  db: { schema: 'pmo' },
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

export async function entrarComGoogle() {
  await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin, queryParams: { hd: 'byutmb.com.br', prompt: 'select_account' } },
  })
}

export async function sair() {
  await supabase.auth.signOut()
}

/** Lança o erro do Supabase com mensagem legível. */
export function ok<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(traduzirErro(r.error.message))
  return r.data
}

export function traduzirErro(msg: string) {
  if (/row-level security|permission denied|42501/i.test(msg)) return 'Você não tem permissão para essa mudança.'
  if (/sem permissão/i.test(msg)) return msg
  return msg
}
