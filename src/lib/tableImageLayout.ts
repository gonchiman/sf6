/** Intrinsic SVG dimensions. Only the PNG encoder applies the 2× output scale. */
export function tableImageLayout(rowCount: number, withBattles = false) {
  if (!Number.isInteger(rowCount) || rowCount < 1 || rowCount > 10) {
    throw new RangeError('表の画像は1〜10行で出力してください。')
  }
  const width = 960
  const margin = 20
  const tableWidth = width - margin * 2
  // The extra header level uses space from the title band, leaving the data rows and PNG size unchanged.
  const headerHeight = withBattles ? 56 : 40
  const top = 120 - headerHeight
  const rowHeight = 40
  const tableHeight = headerHeight + rowCount * rowHeight
  const widths = withBattles ? [108, 132, 56, 160, 108, 94, 92, 92, 78] : Array<number>(4).fill(tableWidth / 4)
  let left = 0
  const columns = widths.map(width => {
    const x = left
    left += width
    return { x, width }
  })
  return {
    width, height: top + tableHeight + margin,
    margin, top, tableWidth, tableHeight, rowHeight, headerHeight, columns,
    padding: withBattles ? 8 : 14, fontSize: 16, titleSize: 19, detailSize: 13,
  }
}
