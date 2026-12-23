'use client'

import { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  History,
  LockKeyhole,
  LogIn,
  LogOut,
  Settings,
  UserRound,
} from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import {
  getAccountMenuProfile,
  signOut,
  subscribeToAuthChanges,
} from '@/services/auth'
import { AuthModal } from './components/AuthModal'
import { LoginModal } from './components/LoginModal'
import { PrintHistoryModal } from './components/PrintHistoryModal'
import { RecoveryModal } from './components/RecoveryModal'
import { RegisterModal } from './components/RegisterModal'
import { SettingsModal } from './components/SettingsModal'
import { useAuthModal } from './hooks/useAuthModal'

type LoginButtonProps = {
  onReviewHistoryLabel: (fileName: string, zplContent: string, historyId: string) => void
  onAuthUserChange: (userId: string | null) => void
}

export function LoginButton({ onReviewHistoryLabel, onAuthUserChange }: LoginButtonProps) {
  const { modal, openLogin, openRegister, openRecovery, closeModal } = useAuthModal()
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<{
    userId: string
    username: string | null
    planName: string
    printHistoryEnabled: boolean
  } | null>(null)
  const [profileError, setProfileError] = useState<{
    userId: string
    message: string
  } | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [settingsModalOpen, setSettingsModalOpen] = useState(false)
  const [historyModalOpen, setHistoryModalOpen] = useState(false)
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(
    () =>
      subscribeToAuthChanges((_event, currentUser) => {
        // A sessão inicial também chega por este listener e sincroniza o usuário com a página.
        setUser(currentUser)
        onAuthUserChange(currentUser?.id ?? null)
        if (!currentUser) {
          setMenuOpen(false)
          setSettingsModalOpen(false)
          setHistoryModalOpen(false)
          setConfirmSignOutOpen(false)
        }
      }),
    [onAuthUserChange],
  )

  useEffect(() => {
    if (!menuOpen) return

    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) {
        setMenuOpen(false)
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false)
    }

    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen])

  const userId = user?.id

  useEffect(() => {
    if (!userId) return

    let active = true

    getAccountMenuProfile(userId)
      .then((accountProfile) => {
        if (active) {
          setProfile({ userId, ...accountProfile })
          setProfileError(null)
        }
      })
      .catch((error: unknown) => {
        if (active) {
          console.error('Erro ao carregar perfil da conta:', error)
          setProfileError({
            userId,
            message: error instanceof Error
              ? error.message
              : 'Não foi possível carregar o perfil.',
          })
        }
      })

    return () => {
      active = false
    }
  }, [userId])

  async function handleSignOut() {
    setSigningOut(true)
    setErrorMessage('')

    try {
      await signOut()
      setConfirmSignOutOpen(false)
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Não foi possível sair da conta.',
      )
    } finally {
      setSigningOut(false)
    }
  }

  if (user) {
    const savedProfile = profile?.userId === user.id ? profile : null
    const metadataUsername = user.user_metadata.username
    const displayName = savedProfile?.username?.trim()
      || (typeof metadataUsername === 'string' && metadataUsername.trim()
        ? metadataUsername
        : user.email ?? 'Conta')
    const activeProfileError = profileError?.userId === user.id
      ? profileError.message
      : ''
    const planName = savedProfile?.planName
      ?? (activeProfileError ? 'Plano indisponível' : 'Carregando plano...')

    return (
      <>
        <div className="relative" ref={menuRef}>
          <button
            className="inline-flex h-9 max-w-64 items-center justify-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] focus-visible:outline-3 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2"
            type="button"
            onClick={() => setMenuOpen((isOpen) => !isOpen)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls="account-menu"
          >
            <UserRound className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{displayName}</span>
            {menuOpen
              ? <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
              : <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />}
          </button>

          {menuOpen && (
            <div
              id="account-menu"
              className="absolute right-0 top-full z-40 mt-2 w-64 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2 text-[var(--ink)] shadow-xl"
              role="menu"
              aria-label="Menu do usuário"
            >
              <div className="px-3 py-2">
                <p className="truncate text-sm font-bold">{displayName}</p>
                <p className="mt-0.5 text-xs text-[var(--muted)]">{planName}</p>
                {activeProfileError && (
                  <p className="mt-1 text-xs text-red-600" role="alert">{activeProfileError}</p>
                )}
              </div>

              <div className="my-1 border-t border-[var(--line)]" role="separator" />

              <button
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-[var(--ink)] transition-colors hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false)
                  setSettingsModalOpen(true)
                }}
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
                Configurações
              </button>
              <button
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${
                  savedProfile?.printHistoryEnabled
                    ? 'text-[var(--ink)] transition-colors hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]'
                    : 'cursor-not-allowed text-[var(--muted)] opacity-60'
                }`}
                type="button"
                role="menuitem"
                disabled={!savedProfile?.printHistoryEnabled}
                aria-label={`Histórico de impressões${savedProfile?.printHistoryEnabled ? '' : ', bloqueado'}`}
                onClick={() => {
                  setMenuOpen(false)
                  setHistoryModalOpen(true)
                }}
              >
                {savedProfile?.printHistoryEnabled ? (
                  <History className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <LockKeyhole className="h-4 w-4 text-red-600" aria-hidden="true" />
                )}
                Histórico de impressões
              </button>

              <div className="my-1 border-t border-[var(--line)]" role="separator" />

              <button
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false)
                  setErrorMessage('')
                  setConfirmSignOutOpen(true)
                }}
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sair da conta
              </button>
            </div>
          )}
        </div>

        {settingsModalOpen && (
          <SettingsModal
            user={user}
            username={displayName}
            onClose={() => setSettingsModalOpen(false)}
            onUsernameUpdated={(username) => {
              setProfile((currentProfile) => (
                currentProfile?.userId === user.id
                  ? { ...currentProfile, username }
                  : currentProfile
              ))
            }}
          />
        )}

        {historyModalOpen && (
          <PrintHistoryModal
            onClose={() => setHistoryModalOpen(false)}
            onReview={(fileName, zplContent, historyId) => {
              setHistoryModalOpen(false)
              onReviewHistoryLabel(fileName, zplContent, historyId)
            }}
          />
        )}

        {confirmSignOutOpen && (
          <AuthModal
            eyebrow="Sua conta"
            title="Sair da conta?"
            description="Tem certeza de que deseja encerrar sua sessão?"
            icon={LogOut}
            onClose={() => setConfirmSignOutOpen(false)}
          >
            {errorMessage && (
              <p className="mt-5 text-sm text-red-600" role="alert">{errorMessage}</p>
            )}
            <div className="mt-7 flex justify-end gap-3">
              <button
                className="h-11 rounded-xl border border-[var(--line)] px-4 text-sm font-semibold text-[var(--ink)] transition hover:bg-[var(--page)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                type="button"
                onClick={() => setConfirmSignOutOpen(false)}
                disabled={signingOut}
              >
                Cancelar
              </button>
              <button
                className="h-11 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
              >
                {signingOut ? 'Saindo...' : 'Sair da conta'}
              </button>
            </div>
          </AuthModal>
        )}
      </>
    )
  }

  return (
    <>
      <button
        className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-[var(--accent)] bg-[var(--accent)] px-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline-3 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2 active:scale-[0.98]"
        type="button"
        onClick={openLogin}
        aria-haspopup="dialog"
        aria-expanded={modal !== null}
      >
        <LogIn className="h-4 w-4" aria-hidden="true" />
        Entrar
      </button>

      {modal === 'login' && (
        <LoginModal onClose={closeModal} onRegister={openRegister} onRecover={openRecovery} />
      )}
      {modal === 'register' && (
        <RegisterModal onClose={closeModal} onLogin={openLogin} />
      )}
      {modal === 'recovery' && (
        <RecoveryModal onClose={closeModal} onLogin={openLogin} />
      )}
    </>
  )
}
