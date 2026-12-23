'use client'

import { useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Mail } from 'lucide-react'
import { requestPasswordRecovery } from '@/services/auth'
import { AuthModal } from './AuthModal'

type RecoveryModalProps = {
  onClose: () => void
  onLogin: () => void
}

export function RecoveryModal({ onClose, onLogin }: RecoveryModalProps) {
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
      await requestPasswordRecovery(String(formData.get('email') ?? ''))
      setMessage('Se o e-mail estiver cadastrado, enviaremos as instruções de recuperação.')
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Não foi possível enviar as instruções de recuperação.',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthModal
      eyebrow="Recuperação de acesso"
      title="Recupere sua senha"
      description="Informe o e-mail associado à sua conta para receber as instruções de recuperação."
      icon={Mail}
      onClose={onClose}
    >
      <form className="mt-7 space-y-5" onSubmit={handleSubmit}>
        <label className="block space-y-2">
          <span className="text-sm font-semibold text-[var(--ink)]">E-mail cadastrado</span>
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

        <button
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-white shadow-lg shadow-black/10 transition hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] active:scale-[0.99]"
          type="submit"
          disabled={loading}
        >
          {loading ? 'Enviando...' : 'Enviar instruções'}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
        {message && <p className="text-sm text-green-700" role="status">{message}</p>}
        {errorMessage && <p className="text-sm text-red-600" role="alert">{errorMessage}</p>}
      </form>

      <button
        className="mt-6 inline-flex w-full items-center justify-center gap-2 border-t border-[var(--line)] pt-5 text-sm font-semibold text-[var(--muted)] transition hover:text-[var(--accent)] focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        type="button"
        onClick={onLogin}
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Voltar para entrar
      </button>
    </AuthModal>
  )
}