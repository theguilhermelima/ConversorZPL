import {
  leitorZpl,
  type GraphicDataUrlEncoder,
} from './leitorZpl'
import { createWatermarkedPreviewSvg } from '@/services/svgRenderer'

export type LocalPreviewPage = {
  svg: string
  labelWidth: number
  labelHeight: number
}

export type LocalZplPreview = {
  pages: LocalPreviewPage[]
  warnings: string[]
}

const encodeGraphic: GraphicDataUrlEncoder = (bytes, bytesPerRow, width, height) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height

  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('Não foi possível preparar o gráfico ZPL neste navegador.')
  }

  const maxImageDataPixels = 1_000_000
  for (let startY = 0; startY < height;) {
    const batchHeight = Math.min(height - startY, Math.max(1, Math.floor(maxImageDataPixels / width)))
    const image = context.createImageData(width, batchHeight)

    for (let row = 0; row < batchHeight; row += 1) {
      const sourceRow = startY + row
      const rowOffset = sourceRow * bytesPerRow
      for (let byteIndex = 0; byteIndex < bytesPerRow; byteIndex += 1) {
        const value = bytes[rowOffset + byteIndex]
        for (let bitIndex = 0; bitIndex < 8; bitIndex += 1) {
          const x = byteIndex * 8 + bitIndex
          const intensity = value & (0x80 >> bitIndex) ? 0 : 255
          const pixelOffset = (row * width + x) * 4
          image.data[pixelOffset] = intensity
          image.data[pixelOffset + 1] = intensity
          image.data[pixelOffset + 2] = intensity
          image.data[pixelOffset + 3] = 255
        }
      }
    }

    context.putImageData(image, 0, startY)
    startY += batchHeight
  }

  return canvas.toDataURL('image/png')
}

export async function generateLocalPreview(zplContent: string): Promise<LocalZplPreview> {
  if (!zplContent.trim()) {
    throw new Error('Insira um código ZPL para gerar a prévia.')
  }

  const converted = await leitorZpl(zplContent, encodeGraphic)
  if (converted.labels.length === 0) {
    throw new Error('O código ZPL não gerou nenhuma página válida.')
  }

  return {
    pages: converted.labels.map((label) => ({
      svg: createWatermarkedPreviewSvg(label),
      labelWidth: label.width,
      labelHeight: label.height,
    })),
    warnings: converted.warnings,
  }
}
