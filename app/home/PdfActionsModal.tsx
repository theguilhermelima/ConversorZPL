'use client'

import { FileDown, Printer } from 'lucide-react'
import { AuthModal } from '../auth/components/AuthModal'
import type { SavedGeneratedPdf } from '@/services/generatedPdfStore'

type PdfActionsModalProps = {
  savedPdf: SavedGeneratedPdf
  onClose: () => void
  onPrint: () => void
  onDownload: () => void
}

export function PdfActionsModal({
  savedPdf,
  onClose,
  onPrint,
  onDownload,
}: PdfActionsModalProps) {
  return (
    <AuthModal
      eyebrow="PDF pronto"
      title="O que deseja fazer?"
      description="O arquivo está salvo neste navegador. Imprimir ou baixar novamente não consome outra cota; gerar um novo PDF consome."
      icon={FileDown}
      onClose={onClose}
    >
      <p className="mt-5 break-all rounded-xl border border-[var(--line)] bg-[var(--page)] p-3 text-sm text-[var(--muted)]">
        {savedPdf.fileName}
        <span className="mt-1 block">
          {savedPdf.pageCount} {savedPdf.pageCount === 1 ? 'etiqueta' : 'etiquetas'}
        </span>
      </p>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <button
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-white transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          type="button"
          onClick={onPrint}
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          Imprimir PDF
        </button>
        <button
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 text-sm font-bold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          type="button"
          onClick={onDownload}
        >
          <FileDown className="h-4 w-4" aria-hidden="true" />
          Baixar PDF
        </button>
      </div>
    </AuthModal>
  )
}
