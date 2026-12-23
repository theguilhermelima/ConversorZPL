'use client'

import { useState, type FormEvent } from 'react'
import { ArrowRight, LockKeyhole, Mail, UserRound } from 'lucide-react'
import { registerWithEmail } from '@/services/auth'
import { AuthModal } from './AuthModal'

type RegisterModalProps = {
  onClose: () => void
  onLogin: () => void
}

export function RegisterModal({ onClose, onLogin }: RegisterModalProps) {
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setMessage('')
    setErrorMessage('')

    const formData = new FormData(event.currentTarget)

    try {
      const data = await registerWithEmail(
        String(formData.get('username') ?? ''),
        String(formData.get('email') ?? ''),
        String(formData.get('password') ?? ''),
      )

      if (data.session) {
        onClose()
      } else {
        setMessage('Conta criada. Verifique seu e-mail para confirmar o cadastro.')
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Não foi possível criar a conta.',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthModal
      eyebrow="Comece agora"
      title="Crie sua conta"
      description="Preencha seus dados para começar a usar o conversor."
      icon={UserRound}
      onClose={onClose}
    >
      <form className="mt-7 space-y-4" onSubmit={handleSubmit}>
        <label className="block space-y-2">
          <span className="text-sm font-semibold text-[var(--ink)]">Nome</span>
          <span className="relative block">
            <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[var(--muted)]" aria-hidden="true" />
            <input
              className="h-12 w-full rounded-xl border border-[var(--line)] bg-[var(--page)] pl-11 pr-4 text-sm text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:ring-4 focus:ring-[var(--accent-soft)]"
              type="text"
              name="username"
              placeholder="Guilherme Lima"
              autoComplete="name"
              required
            />
          </span>
        </label>

        <label className="block space-y-2">
          <span className="text-sm font-semibold text-[var(--ink)]">E-mail</span>
          <span className="relative block">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[var(--muted)]" aria-hidden="true" />
            <input
              className="h-12 w-full rounded-xl border border-[var(--line)] bg-[var(--page)] pl-11 pr-4 text-sm text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:ring-4 focus:ring-[var(--accent-soft)]"
              type="email"
              name="email"
              placeholder="voce@exemplo.com"
              autoComplete="email"
              required
            />
          </span>
        </label>

        <label className="block space-y-2">
          <span className="text-sm font-semibold text-[var(--ink)]">Senha</span>
          <span className="relative block">
            <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[var(--muted)]" aria-hidden="true" />
            <input
              className="h-12 w-full rounded-xl border border-[var(--line)] bg-[var(--page)] pl-11 pr-4 text-sm text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:ring-4 focus:ring-[var(--accent-soft)]"
              type="password"
              name="password"
              placeholder="Crie uma senha"
              autoComplete="new-password"
              minLength={8}
              required
            />
          </span>
        </label>

        <button
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-white shadow-lg shadow-black/10 transition hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] active:scale-[0.99]"
          type="submit"
          disabled={loading}
        >
          {loading ? 'Criando conta...' : 'Criar conta'}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
        {message && <p className="text-sm text-green-700" role="status">{message}</p>}
        {errorMessage && <p className="text-sm text-red-600" role="alert">{errorMessage}</p>}
      </form>

      <p className="mt-6 border-t border-[var(--line)] pt-5 text-center text-sm text-[var(--muted)]">
        Já tem uma conta?{' '}
        <button
          className="font-bold text-[var(--accent)] transition hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          type="button"
          onClick={onLogin}
        >
          Fazer login
        </button>
      </p>
    </AuthModal>
  )
}