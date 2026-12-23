'use client'

import { useEffect } from 'react'
import { X } from 'lucide-react'
import './AlertBanner.css'

const ALERT_AUTO_DISMISS_MS = 5_000

type AlertBannerProps = {
  message: string
  isError: boolean
  onClose: () => void
}

export function AlertBanner({ message, isError, onClose }: AlertBannerProps) {
  useEffect(() => {
    // O cleanup impede que o timer de uma mensagem antiga feche um alerta mais recente.
    const timeoutId = window.setTimeout(onClose, ALERT_AUTO_DISMISS_MS)
    return () => window.clearTimeout(timeoutId)
  }, [message, onClose])

  return (
    <div
      className={`alert-banner ${isError ? 'alert-banner--error' : 'alert-banner--success'}`}
      role={isError ? 'alert' : 'status'}
      aria-atomic="true"
    >
      <p className="alert-banner__message">{message}</p>
      <button
        className="alert-banner__close"
        type="button"
        aria-label="Fechar alerta"
        onClick={onClose}
      >
        <X aria-hidden="true" />
      </button>
    </div>
  )
}
