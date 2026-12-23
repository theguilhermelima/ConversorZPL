import 'server-only'

import { Resvg } from '@resvg/resvg-js'
import { deflateSync } from 'node:zlib'
import path from 'node:path'
import type { ConvertedDocument } from '@/app/home/leitorZpl'
import { createLabelSvg } from '@/services/svgRenderer'
import type { PdfDensityDpmm } from '@/types/pdfDensity'
import type { PdfQuality } from '@/types/pdfQuality'

const LABEL_WIDTH_MM = 100
const LABEL_HEIGHT_MM = 150
const POINTS_PER_MM = 72 / 25.4
const RASTERIZATION_BATCH_SIZE = 4

type PdfPageImage = {
  compressedPixels: Uint8Array
  pixelWidth: number
  pixelHeight: number
  bitsPerComponent: 1 | 8
  pageWidth: number
  pageHeight: number
}

export class PdfSizeLimitError extends Error {
  constructor() {
    super('O PDF gerado excede o tamanho máximo permitido para entrega. Reduza o conteúdo e tente novamente.')
    this.name = 'PdfSizeLimitError'
  }
}

function rasterizeLabel(
  svg: string,
  pixelWidth: number,
  pixelHeight: number,
  pdfQuality: PdfQuality,
): PdfPageImage {
  const rendered = new Resvg(svg, {
    background: '#ffffff',
    font: {
      // defaultFontFamily: 'Arial',
      // sansSerifFamily: 'Arial',
      fontFiles: [
        path.join(process.cwd(), 'public/fonts/Arimo-Regular.ttf'),
        path.join(process.cwd(), 'public/fonts/Arimo-Bold.ttf'),
        path.join(process.cwd(), 'public/fonts/Arimo-Italic.ttf'),
        path.join(process.cwd(), 'public/fonts/Arimo-BoldItalic.ttf'),
      ],
      loadSystemFonts: false,
      defaultFontFamily: 'Arimo',
      sansSerifFamily: 'Arimo',
      },
  }).render()
  const rgba = rendered.pixels
  const bitsPerComponent = pdfQuality === 'bitonal' ? 1 : 8
  const rowBytes = pdfQuality === 'bitonal' ? Math.ceil(pixelWidth / 8) : pixelWidth
  const pixels = new Uint8Array(rowBytes * pixelHeight)

  if (pdfQuality === 'grayscale') {
    for (let pixel = 0, channel = 0; pixel < pixels.length; pixel += 1, channel += 4) {
      pixels[pixel] = (rgba[channel] * 77 + rgba[channel + 1] * 150 + rgba[channel + 2] * 29) >> 8
    }
  } else {
    for (let y = 0; y < pixelHeight; y += 1) {
      for (let x = 0; x < pixelWidth; x += 1) {
        const channel = (y * pixelWidth + x) * 4
        const luminance = (rgba[channel] * 77 + rgba[channel + 1] * 150 + rgba[channel + 2] * 29) >> 8
        if (luminance >= 128) {
          pixels[y * rowBytes + (x >> 3)] |= 1 << (7 - (x & 7))
        }
      }
    }
  }

  return {
    compressedPixels: deflateSync(pixels),
    pixelWidth,
    pixelHeight,
    bitsPerComponent,
    pageWidth: LABEL_WIDTH_MM * POINTS_PER_MM,
    pageHeight: LABEL_HEIGHT_MM * POINTS_PER_MM,
  }
}

function encodeText(value: string) {
  return new TextEncoder().encode(value)
}

function concatenateBytes(chunks: Uint8Array[]) {
  const totalLength = chunks.reduce((total, chunk) => total + chunk.length, 0)
  const result = new Uint8Array(totalLength)
  let offset = 0

  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.length
  }

  return result
}

function createPdf(
  uniqueImages: PdfPageImage[],
  pageImageIndexes: number[],
  maxPdfBytes: number,
) {
  const firstPageObject = 3 + uniqueImages.length
  const pageObjectNumbers = pageImageIndexes.map((_, index) => firstPageObject + index * 2)
  const objects: Uint8Array[][] = [
    [encodeText('<< /Type /Catalog /Pages 2 0 R >>')],
    [
      encodeText(
        `<< /Type /Pages /Kids [${pageObjectNumbers.map((objectNumber) => `${objectNumber} 0 R`).join(' ')}] /Count ${pageImageIndexes.length} >>`,
      ),
    ],
  ]

  for (const image of uniqueImages) {
    objects.push([
      encodeText(
        `<< /Type /XObject /Subtype /Image /Width ${image.pixelWidth} /Height ${image.pixelHeight} /ColorSpace /DeviceGray /BitsPerComponent ${image.bitsPerComponent} /Filter /FlateDecode /Length ${image.compressedPixels.length} >>\nstream\n`,
      ),
      image.compressedPixels,
      encodeText('\nendstream'),
    ])
  }

  for (const [index, imageIndex] of pageImageIndexes.entries()) {
    const page = uniqueImages[imageIndex]
    const pageObject = pageObjectNumbers[index]
    const imageObject = 3 + imageIndex
    const contentObject = pageObject + 1
    const content = encodeText(
      `q\n${page.pageWidth.toFixed(2)} 0 0 ${page.pageHeight.toFixed(2)} 0 0 cm\n/Im0 Do\nQ`,
    )

    objects.push([
      encodeText(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.pageWidth.toFixed(2)} ${page.pageHeight.toFixed(2)}] /Resources << /XObject << /Im0 ${imageObject} 0 R >> >> /Contents ${contentObject} 0 R >>`,
      ),
    ])
    objects.push([
      encodeText(`<< /Length ${content.length} >>\nstream\n`),
      content,
      encodeText('\nendstream'),
    ])
  }

  const chunks: Uint8Array[] = [
    new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52, 10, 37, 226, 227, 207, 211, 10]),
  ]
  const offsets = [0]
  let byteLength = chunks[0].length

  for (const [index, objectChunks] of objects.entries()) {
    offsets.push(byteLength)
    const object = concatenateBytes([
      encodeText(`${index + 1} 0 obj\n`),
      ...objectChunks,
      encodeText('\nendobj\n'),
    ])
    chunks.push(object)
    byteLength += object.length
  }

  const xrefOffset = byteLength
  const xref = [
    `xref\n0 ${objects.length + 1}\n`,
    '0000000000 65535 f \n',
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`),
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`,
  ].join('')
  const xrefBytes = encodeText(xref)
  if (byteLength + xrefBytes.length > maxPdfBytes) {
    throw new PdfSizeLimitError()
  }
  chunks.push(xrefBytes)

  return concatenateBytes(chunks)
}

export async function createLabelsPdf(
  convertedDocument: ConvertedDocument,
  densityDpmm: PdfDensityDpmm,
  pdfQuality: PdfQuality,
  maxPdfBytes: number,
) {
  if (convertedDocument.labels.length === 0) {
    throw new Error('Não há etiquetas convertidas para exportar.')
  }

  const uniqueImages: PdfPageImage[] = []
  const imageIndexesByHash = new Map<string, number[]>()
  const imageIndexBySvg = new Map<string, number>()
  const pageImageIndexes: number[] = []
  let uniqueImageBytes = 0
  const pixelWidth = LABEL_WIDTH_MM * densityDpmm
  const pixelHeight = LABEL_HEIGHT_MM * densityDpmm

  for (const [index, label] of convertedDocument.labels.entries()) {
    const svg = createLabelSvg(label, pixelWidth, pixelHeight)
    let imageIndex = imageIndexBySvg.get(svg)

    if (imageIndex === undefined) {
      const page = rasterizeLabel(svg, pixelWidth, pixelHeight, pdfQuality)
      let hash = 2166136261
      for (const byte of page.compressedPixels) {
        hash = Math.imul(hash ^ byte, 16777619)
      }

      const key = `${page.pixelWidth}x${page.pixelHeight}:${page.bitsPerComponent}:${page.compressedPixels.length}:${hash >>> 0}`
      const candidates = imageIndexesByHash.get(key) ?? []
      imageIndex = candidates.find((candidate) => {
        const pixels = uniqueImages[candidate].compressedPixels
        return pixels.every((byte, byteIndex) => byte === page.compressedPixels[byteIndex])
      })

      if (imageIndex === undefined) {
        if (uniqueImageBytes + page.compressedPixels.byteLength > maxPdfBytes) {
          throw new PdfSizeLimitError()
        }

        imageIndex = uniqueImages.length
        uniqueImages.push(page)
        candidates.push(imageIndex)
        imageIndexesByHash.set(key, candidates)
        uniqueImageBytes += page.compressedPixels.byteLength
      }

      imageIndexBySvg.set(svg, imageIndex)
    }

    pageImageIndexes.push(imageIndex)
    if ((index + 1) % RASTERIZATION_BATCH_SIZE === 0) {
      await new Promise<void>((resolve) => setImmediate(resolve))
    }
  }

  return createPdf(uniqueImages, pageImageIndexes, maxPdfBytes)
}

export function createPdfFileName() {
  const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-').replace('T', '_')
  return `ConversorZPL_Etiquetas_(${timestamp}).pdf`
}
