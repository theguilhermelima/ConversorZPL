'use client'

import { useState, type FormEvent } from 'react'
import {
  CreditCard,
  LockKeyhole,
  Settings,
  UserRound,
} from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import { updatePassword, updateProfileUsername } from '@/services/auth'
import { ThemeToggle } from '@/app/themes/ThemeToggle'
import { AuthModal } from './AuthModal'
import { PlanPanel } from './PlanPanel'

type SettingsModalProps = {
  user: User
  username: string
  onClose: () => void
  onUsernameUpdated: (username: string) => void
}

type SettingsSection = 'profile' | 'subscriptions'

const fieldClassName = 'h-11 w-full rounded-lg border border-[var(--line)] bg-[var(--page)] px-3 text-sm text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:ring-4 focus:ring-[var(--accent-soft)]'
const submitClassName = 'inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-bold text-white transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]'

export function SettingsModal({
  user,
  username,
  onClose,
  onUsernameUpdated,
}: SettingsModalProps) {
  const [section, setSection] = useState<SettingsSection>('profile')
  const [nameLoading, setNameLoading] = useState(false)
  const [passwordLoading, setPasswordLoading] = useState(false)
  const [nameMessage, setNameMessage] = useState('')
  const [nameError, setNameError] = useState('')
  const [passwordMessage, setPasswordMessage] = useState('')
  const [passwordError, setPasswordError] = useState('')

  async function handleNameSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const nextUsername = String(formData.get('username') ?? '').trim()
    setNameLoading(true)
    setNameMessage('')
    setNameError('')

    try {
      await updateProfileUsername(user.id, nextUsername)
      onUsernameUpdated(nextUsername)
      setNameMessage('Nome do perfil atualizado.')
    } catch (error) {
      setNameError(
        error instanceof Error ? error.message : 'Não foi possível atualizar o nome do perfil.',
      )
    } finally {
      setNameLoading(false)
    }
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const password = String(formData.get('password') ?? '')
    const passwordConfirmation = String(formData.get('passwordConfirmation') ?? '')
    setPasswordMessage('')
    setPasswordError('')

    if (password !== passwordConfirmation) {
      setPasswordError('As senhas não coincidem.')
      return
    }

    setPasswordLoading(true)
    try {
      await updatePassword(password)
      form.reset()
      setPasswordMessage('Senha atualizada com sucesso.')
    } catch (error) {
      setPasswordError(
        error instanceof Error ? error.message : 'Não foi possível atualizar a senha.',
      )
    } finally {
      setPasswordLoading(false)
    }
  }

  return (
    <AuthModal
      eyebrow="Sua conta"
      title="Configurações"
      description="Gerencie seu perfil, sua assinatura e suas preferências."
      icon={Settings}
      onClose={onClose}
      size="wide"
    >
      <div className="mt-6 grid gap-6 border-t border-[var(--line)] pt-6 sm:grid-cols-[190px_minmax(0,1fr)]">
        <nav className="flex flex-col gap-1" aria-label="Menu de configurações">
          <button
            className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
              section === 'profile'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--ink)] hover:bg-[var(--page)]'
            }`}
            type="button"
            aria-current={section === 'profile' ? 'page' : undefined}
            onClick={() => setSection('profile')}
          >
            <UserRound className="h-4 w-4" aria-hidden="true" />
            Painel do usuário
          </button>
          <button
            className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
              section === 'subscriptions'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--ink)] hover:bg-[var(--page)]'
            }`}
            type="button"
            aria-current={section === 'subscriptions' ? 'page' : undefined}
            onClick={() => setSection('subscriptions')}
          >
            <CreditCard className="h-4 w-4" aria-hidden="true" />
            Assinaturas
          </button>

          <div className="mt-3 border-t border-[var(--line)] pt-3">
            <p className="mb-2 px-3 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
              Aparência
            </p>
            <div className="flex items-center justify-between gap-2 px-3">
              <span className="text-sm font-medium text-[var(--ink)]">Tema</span>
              <ThemeToggle />
            </div>
          </div>
        </nav>

        <section
          className="min-w-0 border-t border-[var(--line)] pt-5 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0"
          id="settings-panel"
          role="region"
          aria-label={section === 'profile' ? 'Painel do usuário' : 'Assinaturas'}
        >
          {section === 'profile' ? (
            <div className="space-y-6">
              <div>
                <h3 className="text-base font-bold text-[var(--ink)]">Painel do usuário</h3>
                <p className="mt-1 text-sm text-[var(--muted)]">
                  Atualize seu nome de perfil ou altere sua senha.
                </p>
              </div>

              <form className="space-y-3" onSubmit={handleNameSubmit}>
                <label className="block space-y-2">
                  <span className="text-sm font-semibold text-[var(--ink)]">Nome do perfil</span>
                  <input
                    className={fieldClassName}
                    type="text"
                    name="username"
                    defaultValue={username}
                    autoComplete="name"
                    maxLength={80}
                    required
                  />
                </label>
                <button className={submitClassName} type="submit" disabled={nameLoading}>
                  {nameLoading ? 'Salvando...' : 'Salvar nome'}
                </button>
                {nameMessage && <p className="text-sm text-green-700" role="status">{nameMessage}</p>}
                {nameError && <p className="text-sm text-red-600" role="alert">{nameError}</p>}
              </form>

              <form className="space-y-3 border-t border-[var(--line)] pt-5" onSubmit={handlePasswordSubmit}>
                <h4 className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
                  <LockKeyhole className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                  Alterar senha
                </h4>
                <label className="block space-y-2">
                  <span className="text-sm font-semibold text-[var(--ink)]">Nova senha</span>
                  <input
                    className={fieldClassName}
                    type="password"
                    name="password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                  />
                </label>
                <label className="block space-y-2">
                  <span className="text-sm font-semibold text-[var(--ink)]">Confirme a nova senha</span>
                  <input
                    className={fieldClassName}
                    type="password"
                    name="passwordConfirmation"
                    autoComplete="new-password"
                    minLength={8}
                    required
                  />
                </label>
                <button className={submitClassName} type="submit" disabled={passwordLoading}>
                  {passwordLoading ? 'Atualizando...' : 'Atualizar senha'}
                </button>
                {passwordMessage && <p className="text-sm text-green-700" role="status">{passwordMessage}</p>}
                {passwordError && <p className="text-sm text-red-600" role="alert">{passwordError}</p>}
              </form>
            </div>
          ) : (
            <div>
              <h3 className="text-base font-bold text-[var(--ink)]">Assinaturas</h3>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Confira os benefícios e limites disponíveis para sua conta.
              </p>
              <PlanPanel userId={user.id} />
            </div>
          )}
        </section>
      </div>
    </AuthModal>
  )
}
