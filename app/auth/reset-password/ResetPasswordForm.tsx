'use client'

import { useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { updatePassword, subscribeToAuthChanges } from '@/services/auth'

export function ResetPasswordForm() {
  const [checkingLink, setCheckingLink] = useState(true)
  const [canResetPassword, setCanResetPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [complete, setComplete] = useState(false)
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    let recoveryDetected = false

    return subscribeToAuthChanges((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        recoveryDetected = true
        setCanResetPassword(true)
        setCheckingLink(false)
        setErrorMessage('')
      } else if (event === 'INITIAL_SESSION' && !recoveryDetected) {
        setCheckingLink(false)
        setErrorMessage('Este link é inválido ou expirou. Solicite uma nova recuperação de senha.')
      }
    })
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setErrorMessage('')
    setMessage('')

    const formData = new FormData(event.currentTarget)
    const password = String(formData.get('password') ?? '')
    const passwordConfirmation = String(formData.get('passwordConfirmation') ?? '')

    if (password !== passwordConfirmation) {
      setErrorMessage('As senhas não coincidem.')
      setLoading(false)
      return
    }

    try {
      await updatePassword(password)
      setComplete(true)
      setMessage('Senha atualizada com sucesso.')
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Não foi possível atualizar a senha.',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[var(--page)] p-4 text-[var(--ink)]">
      <section className="w-full max-w-[440px] rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-2xl sm:p-8">
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-[var(--accent)]">
          Recuperação de acesso
        </p>
        <h1 className="text-2xl font-bold tracking-tight">Defina uma nova senha</h1>
        {checkingLink && <p className="mt-4 text-sm text-[var(--muted)]">Validando link...</p>}
        {!checkingLink && canResetPassword && !complete && (
          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            <label className="block space-y-2">
              <span className="text-sm font-semibold">Nova senha</span>
              <input
                className="h-12 w-full rounded-xl border border-[var(--line)] bg-[var(--page)] px-4 text-sm outline-none focus:border-[var(--accent)] focus:ring-4 focus:ring-[var(--accent-soft)]"
                type="password"
                name="password"
                autoComplete="new-password"
                minLength={8}
                required
              />
            </label>
            <label className="block space-y-2">
              <span className="text-sm font-semibold">Confirme a nova senha</span>
              <input
                className="h-12 w-full rounded-xl border border-[var(--line)] bg-[var(--page)] px-4 text-sm outline-none focus:border-[var(--accent)] focus:ring-4 focus:ring-[var(--accent-soft)]"
                type="password"
                name="passwordConfirmation"
                autoComplete="new-password"
                minLength={8}
                required
              />
            </label>
            <button
              className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
              type="submit"
              disabled={loading}
            >
              {loading ? 'Atualizando...' : 'Atualizar senha'}
            </button>
          </form>
        )}
        {message && <p className="mt-4 text-sm text-green-700" role="status">{message}</p>}
        {errorMessage && <p className="mt-4 text-sm text-red-600" role="alert">{errorMessage}</p>}
        {complete && (
          <Link className="mt-6 inline-block text-sm font-semibold text-[var(--accent)] hover:underline" href="/">
            Voltar ao conversor
          </Link>
        )}
      </section>
    </main>
  )
}
