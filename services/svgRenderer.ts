import type { ConvertedLabel, LabelElement } from '@/app/home/leitorZpl'

const LABEL_WIDTH_PIXELS = 800
const LABEL_HEIGHT_PIXELS = 1200
const SAFE_MARGIN_PIXELS = 16
const PREVIEW_WIDTH_PIXELS = 400
const PREVIEW_HEIGHT_PIXELS = 600

function escapeXml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&': return '&amp;'
      case '<': return '&lt;'
      case '>': return '&gt;'
      case '"': return '&quot;'
      default: return '&apos;'
    }
  })
}

function formatNumber(value: number) {
  if (!Number.isFinite(value)) {
    throw new Error('As dimensões da etiqueta não permitem gerar este arquivo.')
  }
  return String(value)
}

function renderElement(element: LabelElement) {
  if (element.type === 'rectangle') {
    return `<rect x="${formatNumber(element.x)}" y="${formatNumber(element.y)}" width="${formatNumber(element.width)}" height="${formatNumber(element.height)}" fill="${escapeXml(element.fill)}" stroke="${escapeXml(element.stroke)}" stroke-width="${formatNumber(element.strokeWidth)}"/>`
  }

  if (element.type === 'graphic') {
    if (!element.href.startsWith('data:image/png;base64,')) {
      throw new Error('O gráfico ZPL não pôde ser preparado para o PDF.')
    }

    return `<image x="${formatNumber(element.x)}" y="${formatNumber(element.y)}" width="${formatNumber(element.width)}" height="${formatNumber(element.height)}" href="${escapeXml(element.href)}" preserveAspectRatio="none"/>`
  }

  if (element.type === 'barcode') {
    const bars = element.bars.map((bar) => (
      `<rect x="${formatNumber(element.x + bar.x)}" y="${formatNumber(element.y)}" width="${formatNumber(bar.width)}" height="${formatNumber(element.height)}" fill="${escapeXml(element.fill)}"/>`
    )).join('')

    return `<g>${bars}<text x="${formatNumber(element.x + element.width / 2)}" y="${formatNumber(element.y + element.height + 24)}" fill="${escapeXml(element.fill)}" font-family="Arial, Helvetica, sans-serif" font-size="20" text-anchor="middle">${escapeXml(element.value)}</text></g>`
  }

  if (element.type === 'qrcode') {
    const quietZone = element.quietZoneModules * element.moduleSize
    const path = element.modules.flatMap((row, rowIndex) =>
      row.flatMap((isDark, columnIndex) => {
        if (!isDark) return []

        const x = element.x + quietZone + columnIndex * element.moduleSize
        const y = element.y + quietZone + rowIndex * element.moduleSize
        return [`M${x} ${y}h${element.moduleSize}v${element.moduleSize}h-${element.moduleSize}z`]
      }),
    ).join('')

    return `<g shape-rendering="crispEdges"><rect x="${formatNumber(element.x)}" y="${formatNumber(element.y)}" width="${formatNumber(element.size)}" height="${formatNumber(element.size)}" fill="#ffffff"/><path d="${path}" fill="${escapeXml(element.fill)}"/></g>`
  }

  return `<text x="${formatNumber(element.x)}" y="${formatNumber(element.y)}" fill="${escapeXml(element.fill)}" font-family="Arial, Helvetica, sans-serif" font-size="${formatNumber(element.size)}" text-anchor="${element.anchor ?? 'start'}">${escapeXml(element.value)}</text>`
}

function createPreviewWatermark(width: number, height: number) {
  const text = escapeXml('PRÉVIA · GERE PDF LIMPO')
  const marks = [
    { x: width * 0.25, y: height * 0.16, fontSize: 10, boxWidth: width * 0.44 },
    { x: width * 0.75, y: height * 0.16, fontSize: 10, boxWidth: width * 0.44 },
    { x: width * 0.5, y: height * 0.5, fontSize: 14, boxWidth: width * 0.58 },
    { x: width * 0.25, y: height * 0.84, fontSize: 10, boxWidth: width * 0.44 },
    { x: width * 0.75, y: height * 0.84, fontSize: 10, boxWidth: width * 0.44 },
  ]

  return marks.map(({ x, y, fontSize, boxWidth }) => {
    const boxHeight = fontSize * 1.8
    const boxX = x - boxWidth / 2
    const boxY = y - boxHeight / 2
    const textY = y + fontSize * 0.34
    return `<g transform="rotate(-28 ${formatNumber(x)} ${formatNumber(y)})"><rect x="${formatNumber(boxX)}" y="${formatNumber(boxY)}" width="${formatNumber(boxWidth)}" height="${formatNumber(boxHeight)}" rx="3" fill="#ffffff" fill-opacity="0.76" stroke="#9b2020" stroke-opacity="0.38"/><text x="${formatNumber(x)}" y="${formatNumber(textY)}" fill="#9b2020" fill-opacity="0.78" font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="800" text-anchor="middle">${text}</text></g>`
  }).join('')
}

export function createLabelSvg(
  label: ConvertedLabel,
  width = LABEL_WIDTH_PIXELS,
  height = LABEL_HEIGHT_PIXELS,
  includeWatermark = false,
) {
  if (
    !Number.isFinite(label.width)
    || !Number.isFinite(label.height)
    || label.width <= 0
    || label.height <= 0
  ) {
    throw new Error('As dimensões da etiqueta não permitem gerar este arquivo.')
  }

  const scaleX = width / LABEL_WIDTH_PIXELS
  const scaleY = height / LABEL_HEIGHT_PIXELS
  const safeMarginX = SAFE_MARGIN_PIXELS * scaleX
  const safeMarginY = SAFE_MARGIN_PIXELS * scaleY
  const scale = Math.min(
    (width - safeMarginX * 2) / label.width,
    (height - safeMarginY * 2) / label.height,
  )
  const contentWidth = label.width * scale
  const contentHeight = label.height * scale
  const contentX = (width - contentWidth) / 2
  const contentY = (height - contentHeight) / 2
  const elements = label.elements.map(renderElement).join('')
  const watermark = includeWatermark ? createPreviewWatermark(width, height) : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#ffffff"/><g transform="translate(${contentX} ${contentY}) scale(${scale})">${elements}</g>${watermark}</svg>`
}

export function createWatermarkedPreviewSvg(label: ConvertedLabel) {
  return createLabelSvg(label, PREVIEW_WIDTH_PIXELS, PREVIEW_HEIGHT_PIXELS, true)
}
