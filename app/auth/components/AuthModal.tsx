'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { X, type LucideIcon } from 'lucide-react'

type AuthModalProps = {
  eyebrow: string
  title: string
  description: string
  icon: LucideIcon
  onClose: () => void
  children: ReactNode
  size?: 'default' | 'wide'
}

export function AuthModal({
  eyebrow,
  title,
  description,
  icon: Icon,
  onClose,
  children,
  size = 'default',
}: AuthModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', handleKeyDown)
    const firstInput = dialogRef.current?.querySelector<HTMLInputElement>('input')
    if (firstInput) firstInput.focus()
    else dialogRef.current?.querySelector<HTMLButtonElement>('button')?.focus()

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 grid min-h-full place-items-center overflow-y-auto bg-slate-950/65 p-4 backdrop-blur-[3px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className={`relative my-auto max-h-[calc(100vh-2rem)] w-full overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 text-[var(--ink)] shadow-2xl shadow-black/30 sm:p-8 ${
          size === 'wide' ? 'max-w-[760px]' : 'max-w-[440px]'
        }`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        aria-describedby="auth-modal-description"
      >
        <button
          className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-lg border border-[var(--line)] bg-[var(--page)] text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          type="button"
          onClick={onClose}
          aria-label="Fechar janela"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="mb-5 grid h-12 w-12 place-items-center rounded-2xl border border-[var(--line)] bg-[var(--accent-soft)] text-[var(--accent)]">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-[var(--accent)]">
          {eyebrow}
        </p>
        <h2 id="auth-modal-title" className="pr-10 text-2xl font-bold tracking-tight text-[var(--ink)]">
          {title}
        </h2>
        <p id="auth-modal-description" className="mt-2 text-sm leading-6 text-[var(--muted)]">
          {description}
        </p>

        {children}
      </div>
    </div>
  )
}
