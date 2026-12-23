'use client'

import { useEffect, useState } from 'react'
import { FileText, Pencil, Printer, Trash2 } from 'lucide-react'
import {
  deletePrintHistoryItem,
  getPrintHistory,
  getPrintHistoryContent,
  type PrintHistoryItem,
} from '@/services/converter'
import { AuthModal } from './AuthModal'

type PrintHistoryModalProps = {
  onClose: () => void
  onReview: (fileName: string, zplContent: string, historyId: string) => void
}

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
})

export function PrintHistoryModal({ onClose, onReview }: PrintHistoryModalProps) {
  const [items, setItems] = useState<PrintHistoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [reviewingId, setReviewingId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<PrintHistoryItem | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    getPrintHistory()
      .then((history) => {
        if (active) setItems(history)
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Não foi possível carregar o histórico.',
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  async function handleReview(item: PrintHistoryItem) {
    setReviewingId(item.id)
    setErrorMessage('')

    try {
      const label = await getPrintHistoryContent(item.id)
      onReview(label.fileName, label.zplContent, item.id)
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Não foi possível abrir esta etiqueta.',
      )
    } finally {
      setReviewingId(null)
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return

    setDeletingId(deleteTarget.id)
    setErrorMessage('')

    try {
      await deletePrintHistoryItem(deleteTarget.id)
      setItems((currentItems) => currentItems.filter((item) => item.id !== deleteTarget.id))
      setDeleteTarget(null)
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Não foi possível excluir esta etiqueta.',
      )
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <AuthModal
      eyebrow="Suas etiquetas"
      title="Histórico de impressões"
      description="Revise ou exclua etiquetas salvas na sua conta."
      icon={Printer}
      onClose={onClose}
    >
      <p className="mt-5 rounded-xl border border-[var(--line)] bg-[var(--accent-soft)] p-3 text-sm text-[var(--ink)]">
        O banco de dados guarda as etiquetas por até 5 dias. Depois desse prazo, elas são removidas automaticamente.
      </p>

      {loading && (
        <p className="mt-5 text-sm text-[var(--muted)]" role="status">
          Carregando etiquetas...
        </p>
      )}
      {errorMessage && (
        <p className="mt-4 text-sm text-red-600" role="alert">{errorMessage}</p>
      )}
      {!loading && !errorMessage && items.length === 0 && (
        <p className="mt-5 text-sm text-[var(--muted)]" role="status">
          Nenhuma etiqueta salva nos últimos 5 dias.
        </p>
      )}

      {!loading && items.length > 0 && (
        <ul className="mt-4 max-h-[42vh] space-y-3 overflow-y-auto pr-1">
          {items.map((item) => (
            <li
              className="rounded-xl border border-[var(--line)] bg-[var(--page)] p-3"
              key={item.id}
            >
              <div className="flex items-start gap-3">
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="break-all text-sm font-semibold text-[var(--ink)]">{item.fileName}</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {item.quantity.toLocaleString('pt-BR')} {item.quantity === 1 ? 'etiqueta' : 'etiquetas'}
                    {' · '}
                    {item.outputType === 'pdf' ? 'PDF' : 'Impressão'}
                    {' · '}
                    {dateFormatter.format(new Date(item.createdAt))}
                  </p>
                </div>
              </div>

              {deleteTarget?.id === item.id ? (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3">
                  <p className="text-sm font-medium text-red-800">
                    Tem certeza de que deseja excluir esta etiqueta?
                  </p>
                  <div className="mt-3 flex justify-end gap-2">
                    <button
                      className="h-9 rounded-lg border border-[var(--line)] px-3 text-sm font-semibold text-[var(--ink)]"
                      type="button"
                      onClick={() => setDeleteTarget(null)}
                      disabled={deletingId === item.id}
                    >
                      Cancelar
                    </button>
                    <button
                      className="inline-flex h-9 items-center gap-2 rounded-lg bg-red-600 px-3 text-sm font-semibold text-white disabled:opacity-60"
                      type="button"
                      onClick={handleDelete}
                      disabled={deletingId === item.id}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      {deletingId === item.id ? 'Excluindo...' : 'Excluir'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--line)] px-3 text-sm font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                    type="button"
                    onClick={() => void handleReview(item)}
                    disabled={!item.hasZpl || reviewingId !== null}
                    title={item.hasZpl ? 'Carregar no editor para revisar' : 'O código ZPL não foi salvo para esta etiqueta'}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    {reviewingId === item.id ? 'Abrindo...' : 'Revisar'}
                  </button>
                  <button
                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-red-200 px-3 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    disabled={deletingId !== null}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Deletar
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </AuthModal>
  )
}
