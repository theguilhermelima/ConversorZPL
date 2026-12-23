export const PDF_DENSITIES = [
  { dpmm: 6, dpi: 152 },
  { dpmm: 8, dpi: 203 },
  { dpmm: 12, dpi: 300 },
  { dpmm: 24, dpi: 600 },
] as const

export type PdfDensityDpmm = (typeof PDF_DENSITIES)[number]['dpmm']

export const DEFAULT_PDF_DENSITY_DPMM: PdfDensityDpmm = 8

export function isPdfDensityDpmm(value: unknown): value is PdfDensityDpmm {
  return PDF_DENSITIES.some(({ dpmm }) => dpmm === value)
}
