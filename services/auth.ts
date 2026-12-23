import type { User } from '@supabase/supabase-js'
import { supabase } from '@/utils/database'

export type AvailablePlan = {
  id: string
  name: string
  printLimit: number
  printHistoryEnabled: boolean
  monthlyFee: number
}

export async function signInWithEmail(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  })

  if (error) throw error
  return data
}

export async function registerWithEmail(
  username: string,
  email: string,
  password: string,
) {
  // O trigger do banco lê este metadado para criar o perfil e associá-lo ao plano inicial.
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: { username: username.trim() },
    },
  })

  if (error) throw error
  if (!data.user) throw new Error('O Supabase não retornou o usuário criado.')

  return data
}

export async function requestPasswordRecovery(email: string) {
  // Este endereço também precisa estar permitido em Authentication > URL Configuration no Supabase.
  const redirectTo = new URL('/auth/reset-password', window.location.origin).toString()
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo,
  })

  if (error) throw error
}

export async function updatePassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password })

  if (error) throw error
}

export async function updateProfileUsername(userId: string, username: string) {
  const normalizedUsername = username.trim()
  if (!normalizedUsername) throw new Error('Informe um nome para o perfil.')

  const { data, error } = await supabase
    .from('profiles')
    .update({ username: normalizedUsername })
    .eq('uid', userId)
    .select('uid')
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error('Não foi possível encontrar o perfil da conta.')
}

export async function signOut() {
  const { error } = await supabase.auth.signOut()

  if (error) throw error
}

export async function getAccountMenuProfile(userId: string) {
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('username, current_plan')
    .eq('uid', userId)
    .maybeSingle()

  if (profileError) throw profileError
  if (!profile) throw new Error('Não foi possível encontrar o perfil da conta.')

  if (!profile.current_plan) {
    return {
      username: profile.username,
      planName: 'Sem plano',
      printHistoryEnabled: false,
    }
  }

  const { data: plan, error: planError } = await supabase
    .from('plans')
    .select('name, print_history_status')
    .eq('current_plan', profile.current_plan)
    .maybeSingle()

  if (planError) throw planError

  return {
    username: profile.username,
    planName: plan?.name ?? 'Plano não identificado',
    printHistoryEnabled: plan?.print_history_status ?? false,
  }
}

export async function getAvailablePlans(userId: string) {
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('current_plan')
    .eq('uid', userId)
    .maybeSingle()

  if (profileError) throw profileError
  if (!profile) throw new Error('Não foi possível encontrar o perfil da conta.')

  const { data: plans, error: plansError } = await supabase
    .from('plans')
    .select('current_plan, name, print_limit, print_history_status, monthly_fee')
    .order('monthly_fee', { ascending: true })

  if (plansError) throw plansError

  const availablePlans: AvailablePlan[] = plans.map((plan) => ({
    id: plan.current_plan,
    name: plan.name,
    printLimit: plan.print_limit,
    printHistoryEnabled: plan.print_history_status,
    monthlyFee: Number(plan.monthly_fee),
  }))

  return {
    currentPlanId: profile.current_plan,
    plans: availablePlans,
  }
}

export function subscribeToAuthChanges(
  onChange: (event: string, user: User | null) => void,
) {
  // A assinatura propaga login, logout e recuperação de senha para a interface.
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((event, session) => {
    onChange(event, session?.user ?? null)
  })

  return () => subscription.unsubscribe()
}
