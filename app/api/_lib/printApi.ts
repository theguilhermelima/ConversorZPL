import { createClient } from '@supabase/supabase-js'

function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status })
}

// Cria um cliente limitado à sessão desta requisição, sem credenciais administrativas.
function createRequestClient(accessToken: string) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Configurações do Supabase não encontradas.')
  }

  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
    global: {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  })
}

export async function authenticateRequest(request: Request) {
  // A identidade vem de um token validado pelo Supabase, nunca de um userId enviado pelo navegador.
  const authorization = request.headers.get('authorization')
  const accessToken = authorization?.match(/^Bearer (.+)$/i)?.[1]

  if (!accessToken) {
    return { response: jsonError('Entre na sua conta para continuar.', 401) }
  }

  let client: ReturnType<typeof createRequestClient>

  try {
    client = createRequestClient(accessToken)
  } catch (error) {
    console.error('Erro ao configurar o Supabase no servidor:', error)
    return { response: jsonError('O serviço de impressão não está configurado.', 500) }
  }

  const { data, error } = await client.auth.getUser(accessToken)

  if (error || !data.user) {
    return { response: jsonError('Sua sessão expirou. Entre novamente.', 401) }
  }

  return { client, user: data.user }
}

export async function hasPrintHistoryAccess(
  client: ReturnType<typeof createRequestClient>,
  userId: string,
) {
  // O acesso ao histórico depende do plano atual consultado no banco.
  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('current_plan')
    .eq('uid', userId)
    .maybeSingle()

  if (profileError) throw profileError
  if (!profile?.current_plan) return false

  const { data: plan, error: planError } = await client
    .from('plans')
    .select('print_history_status')
    .eq('current_plan', profile.current_plan)
    .maybeSingle()

  if (planError) throw planError
  return plan?.print_history_status === true
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export function historyExpiryCutoff() {
  // Mantém a consulta do histórico alinhada à limpeza periódica configurada no banco.
  return new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString()
}
