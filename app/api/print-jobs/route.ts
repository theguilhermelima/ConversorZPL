import {
  authenticateRequest,
  isRecord,
} from '../_lib/printApi'
import { getMaxZplRequestBytes, readJsonBody } from '../_lib/readJsonBody'
import { convertZplForServer } from '../_lib/zplPageCounter'
import {
  createLabelsPdf,
  createPdfFileName,
  PdfSizeLimitError,
} from '@/services/pdfGenerator'
import type { ConvertedDocument } from '@/app/home/leitorZpl'
import {
  DEFAULT_PDF_DENSITY_DPMM,
  isPdfDensityDpmm,
} from '@/types/pdfDensity'
import {
  DEFAULT_PDF_QUALITY,
  isPdfQuality,
} from '@/types/pdfQuality'

// Limita o corpo completo enviado à rota; o valor pode ser ajustado por hospedagem no ambiente.
const DEFAULT_MAX_PDF_BYTES = 4_000_000

function getMaxPdfBytes() {
  const configuredLimit = process.env.MAX_GENERATED_PDF_BYTES
  if (configuredLimit === undefined || configuredLimit.trim() === '') {
    return DEFAULT_MAX_PDF_BYTES
  }

  if (!/^[1-9]\d*$/.test(configuredLimit)) {
    throw new Error('MAX_GENERATED_PDF_BYTES deve ser um inteiro positivo.')
  }

  const limit = Number(configuredLimit)
  if (!Number.isSafeInteger(limit)) {
    throw new Error('MAX_GENERATED_PDF_BYTES excede o valor suportado.')
  }

  return limit
}

// Remove caminhos e caracteres incompatíveis antes de registrar o nome no histórico.
function getTextFileName(value: string) {
  const fileName = value.split(/[\\/]/).pop()?.replace(/[<>:"|?*]/g, '_').trim()
  const nameWithoutExtension = fileName?.replace(/\.[^.]+$/, '') || 'etiqueta'
  return `${nameWithoutExtension}.txt`
}

export async function POST(request: Request) {
  const authentication = await authenticateRequest(request)
  if ('response' in authentication) return authentication.response

  let maxRequestBytes: number
  try {
    maxRequestBytes = getMaxZplRequestBytes()
  } catch (error) {
    console.error('Configuração inválida para o tamanho máximo do ZPL:', error)
    return Response.json(
      { error: 'O limite de tamanho do serviço está configurado incorretamente.' },
      { status: 500 },
    )
  }

  const parsedBody = await readJsonBody(request, maxRequestBytes, 'Dados da impressão inválidos.')
  if ('response' in parsedBody) return parsedBody.response
  const body: unknown = parsedBody.body

  if (!isRecord(body)) {
    return Response.json({ error: 'Dados da impressão inválidos.' }, { status: 400 })
  }

  const { fileName, zplContent, outputType, sourceHistoryId } = body
  const densityDpmm = body.densityDpmm === undefined
    ? DEFAULT_PDF_DENSITY_DPMM
    : body.densityDpmm
  const pdfQuality = body.pdfQuality === undefined
    ? DEFAULT_PDF_QUALITY
    : body.pdfQuality
  const validOutputType = outputType === 'print' || outputType === 'pdf'
  const validSourceId = sourceHistoryId === null
    || (typeof sourceHistoryId === 'string'
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sourceHistoryId))

  if (
    typeof fileName !== 'string'
    || typeof zplContent !== 'string'
    || !zplContent.trim()
    || !validOutputType
    || !validSourceId
    || !isPdfDensityDpmm(densityDpmm)
    || !isPdfQuality(pdfQuality)
  ) {
    return Response.json({ error: 'Os dados da impressão não são válidos.' }, { status: 400 })
  }

  let convertedDocument: ConvertedDocument

  try {
    // O servidor interpreta o ZPL e gera o PDF; não usa páginas ou conteúdo renderizado pelo cliente.
    convertedDocument = await convertZplForServer(zplContent)
  } catch (error) {
    console.error('Erro ao interpretar o ZPL no servidor:', error)
    return Response.json(
      {
        error: error instanceof Error
          ? error.message
          : 'Não foi possível validar o arquivo ZPL.',
      },
      { status: 422 },
    )
  }

  const pageCount = convertedDocument.labels.length
  let pdf: Uint8Array | null = null
  let pdfFileName: string | null = null

  if (outputType === 'pdf') {
    const { data: usageData, error: usageError } = await authentication.client.rpc('get_print_usage')

    if (usageError) {
      console.error('Erro ao pré-validar a cota antes da geração server-side:', {
        code: usageError.code,
        message: usageError.message,
      })
      return Response.json(
        {
          error: usageError.code === 'PGRST202' || usageError.code === '42883'
            ? 'A consulta de cotas ainda não está instalada no banco. Aplique a migration mais recente no Supabase.'
            : 'Não foi possível verificar sua cota de impressão.',
        },
        { status: usageError.code === 'PGRST202' || usageError.code === '42883' ? 503 : 500 },
      )
    }

    const usage = Array.isArray(usageData) ? usageData[0] : null
    if (
      !isRecord(usage)
      || typeof usage.plan_name !== 'string'
      || typeof usage.remaining_quantity !== 'number'
      || !Number.isInteger(usage.remaining_quantity)
      || usage.remaining_quantity < 0
    ) {
      console.error('Resposta inválida ao pré-validar a cota para gerar PDF.')
      return Response.json({ error: 'Não foi possível verificar sua cota de impressão.' }, { status: 500 })
    }

    if (usage.plan_name.trim().toLowerCase() === 'free' && densityDpmm > 8) {
      return Response.json(
        { error: 'As densidades de 12 e 24 dpmm estão disponíveis apenas nos planos pagos. O plano Free permite até 8 dpmm.' },
        { status: 403 },
      )
    }

    if (pageCount > usage.remaining_quantity) {
      return Response.json(
        {
          error: `Limite do plano excedido: o arquivo tem ${pageCount} páginas e restam ${usage.remaining_quantity} impressões hoje.`,
          pageCount,
          remainingQuantity: usage.remaining_quantity,
        },
        { status: 429 },
      )
    }

    let maxPdfBytes: number
    try {
      maxPdfBytes = getMaxPdfBytes()
    } catch (error) {
      console.error('Configuração inválida para o tamanho máximo do PDF:', error)
      return Response.json(
        { error: 'O limite de tamanho do PDF está configurado incorretamente.' },
        { status: 500 },
      )
    }

    try {
      pdf = await createLabelsPdf(convertedDocument, densityDpmm, pdfQuality, maxPdfBytes)
      pdfFileName = createPdfFileName()
    } catch (error) {
      if (error instanceof PdfSizeLimitError) {
        return Response.json({ error: error.message }, { status: 413 })
      }

      console.error('Erro ao gerar PDF no servidor:', error)
      return Response.json(
        {
          error: error instanceof Error
            ? error.message
            : 'Não foi possível gerar o PDF no servidor.',
        },
        { status: 500 },
      )
    }

    if (pdf.byteLength > maxPdfBytes) {
      return Response.json(
        { error: 'O PDF gerado excede o tamanho máximo permitido para entrega. Reduza o conteúdo e tente novamente.' },
        { status: 413 },
      )
    }
  }

  // Esta RPC valida o plano e reserva todas as páginas atomicamente antes de liberar a saída.
  const { data, error } = await authentication.client.rpc('reserve_print_job', {
    p_file_name: getTextFileName(fileName),
    p_zpl_content: zplContent,
    p_requested_quantity: pageCount,
    p_output_type: outputType,
    p_source_history_id: sourceHistoryId,
  })

  if (error) {
    console.error('Erro ao verificar/reservar a cota no Supabase:', {
      code: error.code,
      message: error.message,
    })

    if (
      error.code === 'PGRST202'
      || error.code === 'PGRST204'
      || error.code === '42883'
      || error.code === '42703'
      || error.code === '42P01'
    ) {
      return Response.json(
        { error: 'A estrutura de cotas ainda não está instalada no banco. Aplique as migrações de impressão no Supabase.' },
        { status: 503 },
      )
    }

    const status = error.code === '22023' ? 400 : 500
    return Response.json(
      { error: error.message || 'Não foi possível verificar sua cota de impressão.' },
      { status },
    )
  }

  const reservation = Array.isArray(data) ? data[0] : null
  if (
    !isRecord(reservation)
    || typeof reservation.allowed_quantity !== 'number'
    || typeof reservation.remaining_quantity !== 'number'
  ) {
    console.error('Resposta inválida ao reservar a cota de impressão.')
    return Response.json({ error: 'Não foi possível verificar sua cota de impressão.' }, { status: 500 })
  }

  if (
    reservation.allowed_quantity !== 0
    && reservation.allowed_quantity !== pageCount
  ) {
    // Uma autorização parcial deixaria o PDF/etiqueta inconsistente com a quantidade debitada.
    console.error('A função de cota do banco ainda autorizou apenas parte do PDF.')
    return Response.json(
      { error: 'O banco ainda usa a validação antiga de cotas. Aplique a migração mais recente e tente novamente.' },
      { status: 503 },
    )
  }

  if (reservation.allowed_quantity === 0) {
    return Response.json(
      {
        error: `Limite do plano excedido: o arquivo tem ${pageCount} páginas e restam ${reservation.remaining_quantity} impressões hoje.`,
        pageCount,
        remainingQuantity: reservation.remaining_quantity,
      },
      { status: 429 },
    )
  }

  const historyId = typeof reservation.history_id === 'string' ? reservation.history_id : null
  if (outputType === 'pdf' && pdf && pdfFileName) {
    const headers = new Headers({
      'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="${pdfFileName}"`,
      'Content-Length': String(pdf.byteLength),
      'Content-Type': 'application/pdf',
      'X-Pdf-File-Name': pdfFileName,
      'X-Print-Page-Count': String(pageCount),
      'X-Print-Remaining-Quantity': String(reservation.remaining_quantity),
    })
    if (historyId) headers.set('X-Print-History-Id', historyId)

    const responseBuffer = new ArrayBuffer(pdf.byteLength)
    new Uint8Array(responseBuffer).set(pdf)
    return new Response(responseBuffer, { headers })
  }

  return Response.json({
    pageCount,
    remainingQuantity: reservation.remaining_quantity,
    historyId,
  }, {
    headers: { 'Cache-Control': 'no-store' },
  })
}
