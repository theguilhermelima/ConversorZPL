import { supabase } from '@/utils/database'
import type { PdfDensityDpmm } from '@/types/pdfDensity'
import type { PdfQuality } from '@/types/pdfQuality'

export type PrintOutputType = 'print' | 'pdf'

export type ServerGeneratedPdf = {
  pdf: Blob
  fileName: string
  pageCount: number
  remainingQuantity: number
  historyId: string | null
}

export type PrintUsageSnapshot = {
  planName: string
  printLimit: number
  usedQuantity: number
  remainingQuantity: number
  usageDate: string
  printHistoryEnabled: boolean
}

export type PrintHistoryItem = {
  id: string
  fileName: string
  quantity: number
  outputType: PrintOutputType
  status: string
  createdAt: string
  hasZpl: boolean
}

export function downloadPdf(pdf: Blob, fileName: string) {
  const url = URL.createObjectURL(pdf)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function printPdf(pdf: Blob) {
  const url = URL.createObjectURL(pdf)
  const printWindow = window.open(url, '_blank')

  if (!printWindow) {
    URL.revokeObjectURL(url)
    throw new Error('O navegador bloqueou a janela do PDF. Permita pop-ups e tente imprimir novamente.')
  }

  printWindow.opener = null

  let printRequested = false
  let fallbackTimeout = 0
  let closeWatch = 0
  const releasePdfUrl = () => {
    window.clearInterval(closeWatch)
    URL.revokeObjectURL(url)
  }
  const requestPrint = () => {
    if (printRequested) return
    if (printWindow.closed) {
      releasePdfUrl()
      return
    }
    printRequested = true
    window.clearTimeout(fallbackTimeout)
    printWindow.focus()
    printWindow.print()
  }

  printWindow.addEventListener('load', requestPrint, { once: true })
  fallbackTimeout = window.setTimeout(requestPrint, 1_000)
  closeWatch = window.setInterval(() => {
    if (printWindow.closed) releasePdfUrl()
  }, 1_000)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isPrintUsageSnapshot(value: unknown): value is PrintUsageSnapshot {
  return isRecord(value)
    && typeof value.planName === 'string'
    && typeof value.printLimit === 'number'
    && Number.isInteger(value.printLimit)
    && value.printLimit >= 0
    && typeof value.usedQuantity === 'number'
    && Number.isInteger(value.usedQuantity)
    && value.usedQuantity >= 0
    && typeof value.remainingQuantity === 'number'
    && Number.isInteger(value.remainingQuantity)
    && value.remainingQuantity >= 0
    && typeof value.usageDate === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(value.usageDate)
    && typeof value.printHistoryEnabled === 'boolean'
}

async function getAccessToken() {
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  if (!data.session?.access_token) {
    throw new Error('Entre na sua conta para imprimir e acessar o histórico.')
  }
  return data.session.access_token
}

async function authenticatedRequest(path: string, init?: RequestInit) {
  // Todas as rotas privadas recebem o token atual; a API valida a sessão antes de acessar o banco.
  const accessToken = await getAccessToken()

  const response = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      ...init?.headers,
    },
  })

  let payload: unknown

  try {
    payload = await response.json()
  } catch {
    throw new Error('O servidor retornou uma resposta inválida.')
  }

  if (!isRecord(payload)) {
    throw new Error('O servidor retornou uma resposta inválida.')
  }

  if (!response.ok) {
    throw new Error(
      typeof payload.error === 'string'
        ? payload.error
        : 'Não foi possível concluir a solicitação.',
    )
  }

  return payload
}

export async function getPrintUsage(): Promise<PrintUsageSnapshot> {
  const payload = await authenticatedRequest('/api/print-usage')
  // Valida o JSON de rede antes de expô-lo ao estado da interface.
  if (!isRecord(payload) || !isPrintUsageSnapshot(payload.usage)) {
    throw new Error('O servidor retornou uma cota de impressão inválida.')
  }

  return payload.usage
}

export async function generatePdfOnServer(input: {
  fileName: string
  zplContent: string
  sourceHistoryId: string | null
  densityDpmm: PdfDensityDpmm
  pdfQuality: PdfQuality
}): Promise<ServerGeneratedPdf> {
  // O servidor interpreta o ZPL, gera o PDF e só o retorna após reservar a cota.
  const accessToken = await getAccessToken()
  const response = await fetch('/api/print-jobs', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ ...input, outputType: 'pdf' }),
  })

  if (!response.ok) {
    if (response.status === 413) {
      try {
        const payload: unknown = await response.json()
        if (isRecord(payload) && typeof payload.error === 'string') {
          throw new Error(payload.error)
        }
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error
      }

      // A Vercel também pode devolver 413 antes de a rota gerar a resposta JSON da aplicação.
      throw new Error('O conteúdo enviado ultrapassa o limite de tamanho permitido. Reduza o arquivo e tente novamente.')
    }

    let message = 'O servidor não conseguiu gerar o PDF. Tente novamente.'
    try {
      const payload: unknown = await response.json()
      if (isRecord(payload) && typeof payload.error === 'string') {
        message = payload.error
      }
    } catch (error) {
      console.error('O servidor retornou uma resposta de erro inválida para o PDF:', error)
    }
    throw new Error(message)
  }

  if (response.headers.get('content-type')?.split(';')[0] !== 'application/pdf') {
    throw new Error('O servidor retornou um arquivo inválido.')
  }

  const pageCount = Number(response.headers.get('x-print-page-count'))
  const remainingQuantity = Number(response.headers.get('x-print-remaining-quantity'))
  const fileName = response.headers.get('x-pdf-file-name')
  const historyId = response.headers.get('x-print-history-id')
  if (
    !Number.isInteger(pageCount)
    || pageCount < 1
    || !Number.isInteger(remainingQuantity)
    || remainingQuantity < 0
    || !fileName
    || (historyId !== null && !/^[0-9a-f-]{36}$/i.test(historyId))
  ) {
    throw new Error('O servidor retornou dados inválidos para o PDF.')
  }

  const pdf = await response.blob()
  if (pdf.size === 0) throw new Error('O servidor retornou um PDF vazio.')

  return {
    pdf,
    fileName,
    pageCount,
    remainingQuantity,
    historyId,
  }
}

export async function completePrintJob(historyId: string) {
  const payload = await authenticatedRequest(
    `/api/print-jobs/${encodeURIComponent(historyId)}`,
    { method: 'PATCH' },
  )

  if (payload.completed !== true) {
    throw new Error('Não foi possível atualizar o registro da impressão.')
  }
}

export async function getPrintHistory(): Promise<PrintHistoryItem[]> {
  const payload = await authenticatedRequest('/api/print-history')

  if (!Array.isArray(payload.items)) {
    throw new Error('O servidor retornou uma lista de histórico inválida.')
  }

  return payload.items.map((item: unknown) => {
    if (
      !isRecord(item)
      || typeof item.id !== 'string'
      || typeof item.fileName !== 'string'
      || typeof item.quantity !== 'number'
      || (item.outputType !== 'print' && item.outputType !== 'pdf')
      || typeof item.status !== 'string'
      || typeof item.createdAt !== 'string'
      || typeof item.hasZpl !== 'boolean'
    ) {
      throw new Error('O servidor retornou um item de histórico inválido.')
    }

    return {
      id: item.id,
      fileName: item.fileName,
      quantity: item.quantity,
      outputType: item.outputType,
      status: item.status,
      createdAt: item.createdAt,
      hasZpl: item.hasZpl,
    }
  })
}

export async function getPrintHistoryContent(id: string) {
  const payload = await authenticatedRequest(
    `/api/print-history/${encodeURIComponent(id)}`,
  )

  if (typeof payload.fileName !== 'string' || typeof payload.zplContent !== 'string') {
    throw new Error('O servidor retornou uma etiqueta inválida.')
  }

  return { fileName: payload.fileName, zplContent: payload.zplContent }
}

export async function deletePrintHistoryItem(id: string) {
  const payload = await authenticatedRequest(
    `/api/print-history/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  )

  if (payload.deleted !== true) {
    throw new Error('Não foi possível excluir a etiqueta.')
  }
}
