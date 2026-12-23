'use client'

import { useRef, type ChangeEvent } from 'react'
import { Upload } from 'lucide-react'
import { validateZplFile } from './utils/validateZplFile'

type ZplFileUploadProps = {
  onFileLoaded: (content: string, filename: string) => void
  onError: (message: string | null) => void
}

export function ZplFileUpload({ onFileLoaded, onError }: ZplFileUploadProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return

    try {
      const validationError = validateZplFile(file)
      if (validationError) {
        onError(validationError)
        return
      }

      onFileLoaded(await file.text(), file.name)
      onError(null)
    } catch (error) {
      const detail = error instanceof Error ? ` ${error.message}` : ''
      onError(`Não foi possível ler este arquivo de texto.${detail}`)
    } finally {
      input.value = ''
    }
  }

  return (
    <>
      <input
        ref={fileInputRef}
        className="file-input-hidden"
        type="file"
        accept=".zpl,.txt,text/plain"
        aria-label="Selecionar arquivo de texto ZPL"
        aria-hidden="true"
        tabIndex={-1}
        onChange={handleFileChange}
      />
      <button className="import-button" type="button" onClick={() => fileInputRef.current?.click()}>
        <Upload aria-hidden="true" />
        Importar
      </button>
    </>
  )
}
