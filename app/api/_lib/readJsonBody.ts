const DEFAULT_MAX_REQUEST_BYTES = 4_000_000

export type JsonBodyResult =
  | { body: unknown; response?: never }
  | { body?: never; response: Response }

export function getMaxZplRequestBytes() {
  const configuredLimit = process.env.MAX_ZPL_REQUEST_BYTES
  if (configuredLimit === undefined || configuredLimit.trim() === '') {
    return DEFAULT_MAX_REQUEST_BYTES
  }

  if (!/^[1-9]\d*$/.test(configuredLimit)) {
    throw new Error('MAX_ZPL_REQUEST_BYTES deve ser um inteiro positivo.')
  }

  const limit = Number(configuredLimit)
  if (!Number.isSafeInteger(limit)) {
    throw new Error('MAX_ZPL_REQUEST_BYTES excede o valor suportado.')
  }

  return limit
}

export async function readJsonBody(
  request: Request,
  maxBytes: number,
  invalidBodyMessage: string,
): Promise<JsonBodyResult> {
  const contentLength = request.headers.get('content-length')
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return { response: Response.json({ error: 'Tamanho da requisição inválido.' }, { status: 400 }) }
    }

    const declaredLength = Number(contentLength)
    if (!Number.isSafeInteger(declaredLength)) {
      return { response: Response.json({ error: 'Tamanho da requisição inválido.' }, { status: 400 }) }
    }
    if (declaredLength > maxBytes) {
      return {
        response: Response.json(
          { error: 'O conteúdo enviado excede o limite de tamanho permitido.' },
          { status: 413 },
        ),
      }
    }
  }

  if (!request.body) {
    return { response: Response.json({ error: invalidBodyMessage }, { status: 400 }) }
  }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      totalBytes += value.byteLength
      if (totalBytes > maxBytes) {
        try {
          await reader.cancel()
        } catch (error) {
          console.error('Não foi possível cancelar a leitura do corpo excedente:', error)
        }
        return {
          response: Response.json(
            { error: 'O conteúdo enviado excede o limite de tamanho permitido.' },
            { status: 413 },
          ),
        }
      }

      chunks.push(value)
    }
  } catch {
    return { response: Response.json({ error: 'Não foi possível ler os dados enviados.' }, { status: 400 }) }
  } finally {
    reader.releaseLock()
  }

  const bytes = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }

  try {
    return { body: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown }
  } catch {
    return { response: Response.json({ error: invalidBodyMessage }, { status: 400 }) }
  }
}
