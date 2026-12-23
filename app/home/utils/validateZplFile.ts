const SUPPORTED_ZPL_FILE = /\.(zpl|txt)$/i

export function validateZplFile(file: File): string | null {
  if (!SUPPORTED_ZPL_FILE.test(file.name)) {
    return 'Selecione um arquivo com extensão .zpl ou .txt.'
  }

  if (file.size === 0) {
    return 'O arquivo selecionado está vazio.'
  }

  return null
}
