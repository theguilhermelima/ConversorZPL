export type SavedGeneratedPdf = {
  profileId: string
  pdf: Blob
  fileName: string
  pageCount: number
  generatedAt: string
}

const DATABASE_NAME = 'conversorzpl-local-files'
const DATABASE_VERSION = 1
const OBJECT_STORE_NAME = 'generated-pdfs'

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('Este navegador não oferece armazenamento local para o PDF.'))
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)

    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(OBJECT_STORE_NAME)) {
        database.createObjectStore(OBJECT_STORE_NAME, { keyPath: 'profileId' })
      }
    }

    request.onerror = () => {
      reject(request.error ?? new Error('Não foi possível abrir o armazenamento local do PDF.'))
    }

    request.onblocked = () => {
      reject(new Error('Feche outras abas do ConversorZPL e tente abrir o PDF novamente.'))
    }

    request.onsuccess = () => {
      const database = request.result
      database.onversionchange = () => database.close()
      resolve(database)
    }
  })
}

function isSavedGeneratedPdf(value: unknown): value is SavedGeneratedPdf {
  return typeof value === 'object'
    && value !== null
    && 'profileId' in value
    && typeof value.profileId === 'string'
    && 'pdf' in value
    && value.pdf instanceof Blob
    && value.pdf.type === 'application/pdf'
    && 'fileName' in value
    && typeof value.fileName === 'string'
    && 'pageCount' in value
    && typeof value.pageCount === 'number'
    && Number.isInteger(value.pageCount)
    && value.pageCount > 0
    && 'generatedAt' in value
    && typeof value.generatedAt === 'string'
    && Number.isFinite(Date.parse(value.generatedAt))
}

function getTransactionError(transaction: IDBTransaction, action: string) {
  if (transaction.error?.name === 'QuotaExceededError') {
    return new Error('O navegador ficou sem espaço para salvar o PDF. Libere espaço e tente novamente.')
  }

  return transaction.error ?? new Error(`Não foi possível ${action} no armazenamento local.`)
}

export async function saveLatestGeneratedPdf(record: SavedGeneratedPdf): Promise<void> {
  const database = await openDatabase()

  await new Promise<void>((resolve, reject) => {
    let transaction: IDBTransaction

    try {
      transaction = database.transaction(OBJECT_STORE_NAME, 'readwrite')
      transaction.objectStore(OBJECT_STORE_NAME).put(record)
    } catch (error) {
      database.close()
      reject(error)
      return
    }

    transaction.oncomplete = () => {
      database.close()
      resolve()
    }
    transaction.onerror = () => {
      database.close()
      reject(getTransactionError(transaction, 'salvar o PDF'))
    }
    transaction.onabort = () => {
      database.close()
      reject(getTransactionError(transaction, 'salvar o PDF'))
    }
  })
}

export async function getLatestGeneratedPdf(profileId: string): Promise<SavedGeneratedPdf | null> {
  const database = await openDatabase()

  return new Promise((resolve, reject) => {
    let transaction: IDBTransaction
    let result: unknown

    try {
      transaction = database.transaction(OBJECT_STORE_NAME, 'readonly')
      const request = transaction.objectStore(OBJECT_STORE_NAME).get(profileId)
      request.onsuccess = () => {
        result = request.result
      }
    } catch (error) {
      database.close()
      reject(error)
      return
    }

    transaction.oncomplete = () => {
      database.close()

      if (result === undefined) {
        resolve(null)
      } else if (isSavedGeneratedPdf(result) && result.profileId === profileId) {
        resolve(result)
      } else {
        reject(new Error('O PDF salvo no navegador está inválido. Gere um novo arquivo para substituí-lo.'))
      }
    }
    transaction.onerror = () => {
      database.close()
      reject(getTransactionError(transaction, 'ler o PDF'))
    }
    transaction.onabort = () => {
      database.close()
      reject(getTransactionError(transaction, 'ler o PDF'))
    }
  })
}
