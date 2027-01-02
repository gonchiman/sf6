export function chartPngFilename(filename: string): string {
  const clean = filename.replace(/\.png$/i, '').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, '-')
    .replace(/^[. ]+|[. ]+$/g, '') || 'グラフ'
  const reserved = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(clean)
  const stem = reserved ? '画像_' + clean : clean
  const encoder = new TextEncoder()
  if (encoder.encode(stem + '.png').length <= 240) return stem + '.png'
  const suffix = stem.match(/(?:_幅1920px)?_比率(?:16x9|自動)$/)?.[0] ?? ''
  const parts = stem.slice(0, stem.length - suffix.length).split('_')
  const ending = (omitted: number) => '_ほか' + omitted + '項目' + suffix + '.png'
  let prefix = ''
  for (const [index, part] of parts.entries()) {
    const next = prefix ? prefix + '_' + part : part
    if (encoder.encode(next + ending(parts.length - index - 1)).length > 240) {
      if (prefix) return prefix + ending(parts.length - index)
      const tail = '…' + ending(parts.length)
      for (const char of part) {
        if (encoder.encode(prefix + char + tail).length > 240) break
        prefix += char
      }
      return prefix + tail
    }
    prefix = next
  }
  return stem + '.png'
}

/** Only accept verified layouts up to the full HD export size, independent of preview zoom. */
export function pngDimensions({ width, height }: { width: number; height: number }) {
  const w = width * 2, h = height * 2
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > 1920 || h > 1080 || w * h > 1920 * 1080) {
    throw new RangeError('画像の寸法が出力範囲外です。')
  }
  return { width: w, height: h }
}

export async function saveChartPng(svg: SVGSVGElement, filename: string): Promise<void> {
  const { width, height } = pngDimensions(svg.viewBox.baseVal)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('画像を描画できませんでした。')

  // Snapshot before awaiting decode so a refresh cannot change the selected chart.
  const snapshot = svg.cloneNode(true) as SVGSVGElement
  snapshot.removeAttribute('xmlns') // XMLSerializer supplies the SVG namespace.
  snapshot.setAttribute('width', String(canvas.width))
  snapshot.setAttribute('height', String(canvas.height))
  const xml = new XMLSerializer().serializeToString(snapshot)
  const source = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = source
    await image.decode()
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
  } finally {
    URL.revokeObjectURL(source)
  }

  const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!png) throw new Error('PNG画像を作成できませんでした。')
  const link = document.createElement('a')
  link.download = chartPngFilename(filename)
  link.href = URL.createObjectURL(png)
  try {
    link.click()
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  }
}
