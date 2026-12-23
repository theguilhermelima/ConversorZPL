import { createClient } from '@supabase/supabase-js'

// Esta chave pública é protegida pelas políticas RLS; nunca use a service_role no navegador.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Configurações do Supabase não encontradas.')
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
