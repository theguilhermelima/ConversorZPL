export const PDF_QUALITIES = [
  { value: 'grayscale', label: 'Grayscale' },
  { value: 'bitonal', label: 'Bitonal' },
] as const

export type PdfQuality = (typeof PDF_QUALITIES)[number]['value']

export const DEFAULT_PDF_QUALITY: PdfQuality = 'grayscale'

export function isPdfQuality(value: unknown): value is PdfQuality {
  return PDF_QUALITIES.some(({ value: quality }) => quality === value)
}
