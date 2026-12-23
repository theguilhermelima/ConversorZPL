'use client'

import { useState, type FormEvent } from 'react'
import { ArrowRight, LockKeyhole, Mail } from 'lucide-react'
import { signInWithEmail } from '@/services/auth'
import { AuthModal } from './AuthModal'

type LoginModalProps = {
  onClose: () => void
  onRegister: () => void
  onRecover: () => void
}

export function LoginModal({ onClose, onRegister, onRecover }: LoginModalProps) {
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setErrorMessage('')

    const formData = new FormData(event.currentTarget)

    try {
      await signInWithEmail(
        String(formData.get('email') ?? ''),
        String(formData.get('password') ?? ''),
      )
      onClose()
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Não foi possível entrar na conta.',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthModal
      eyebrow="Bem-vindo de volta"
      title="Entre na sua conta"
      description="Acesse seu espaço e continue convertendo suas etiquetas."
      icon={LockKeyhole}
      onClose={onClose}
    >
      <form className="mt-7 space-y-5" onSubmit={handleSubmit}>
        <label className="block space-y-2">
          <span className="text-sm font-semibold text-[var(--ink)]">E-mail</span>
          <span className="relative block">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[var(--muted)]" aria-hidden="true" />
            <input
              className="h-12 w-full rounded-xl border border-[var(--line)] bg-[var(--page)] pl-11 pr-4 text-sm text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:ring-4 focus:ring-[var(--accent-soft)]"
              type="email"
              name="email"
              placeholder="voce@exemplo.com"
              autoComplete="off"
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
              placeholder="Digite sua senha"
              autoComplete="off"
              required
            />
          </span>
        </label>

        <div className="-mt-1 flex justify-end">
          <button
            className="text-sm font-semibold text-[var(--accent)] transition hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            type="button"
            onClick={onRecover}
          >
            Esqueceu a senha?
          </button>
        </div>

        <button
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-white shadow-lg shadow-black/10 transition hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] active:scale-[0.99]"
          type="submit"
          disabled={loading}
        >
          {loading ? 'Entrando...' : 'Entrar'}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
        {errorMessage && <p className="text-sm text-red-600" role="alert">{errorMessage}</p>}
      </form>

      <p className="mt-6 border-t border-[var(--line)] pt-5 text-center text-sm text-[var(--muted)]">
        Ainda não tem uma conta?{' '}
        <button
          className="font-bold text-[var(--accent)] transition hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          type="button"
          onClick={onRegister}
        >
          Criar conta
        </button>
      </p>
    </AuthModal>
  )
}