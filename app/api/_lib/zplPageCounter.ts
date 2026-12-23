import { PNG } from 'pngjs'
import {
  leitorZpl,
  type ConvertedDocument,
  type GraphicDataUrlEncoder,
} from '../../home/leitorZpl'

const encodeGraphic: GraphicDataUrlEncoder = (bytes, bytesPerRow, width, height) => {
  const png = new PNG({ width, height })

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * bytesPerRow
    for (let byteIndex = 0; byteIndex < bytesPerRow; byteIndex += 1) {
      const value = bytes[rowOffset + byteIndex]
      for (let bitIndex = 0; bitIndex < 8; bitIndex += 1) {
        const x = byteIndex * 8 + bitIndex
        const intensity = value & (0x80 >> bitIndex) ? 0 : 255
        const pixelOffset = (y * width + x) * 4
        png.data[pixelOffset] = intensity
        png.data[pixelOffset + 1] = intensity
        png.data[pixelOffset + 2] = intensity
        png.data[pixelOffset + 3] = 255
      }
    }
  }

  return `data:image/png;base64,${PNG.sync.write(png).toString('base64')}`
}

export async function convertZplForServer(
  zplContent: string,
): Promise<ConvertedDocument> {
  const converted = await leitorZpl(zplContent, encodeGraphic)
  if (converted.labels.length === 0) {
    throw new Error('O código ZPL não gerou nenhuma página válida.')
  }

  return converted
}

// A contagem vem do mesmo parser que produz as páginas efetivamente entregues.
export async function countZplPages(zplContent: string) {
  const converted = await convertZplForServer(zplContent)
  return converted.labels.length
}
