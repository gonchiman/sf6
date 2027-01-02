import type { MrMatchRow } from './mrProgress.ts'

/** Intrinsic SVG dimensions. Only the PNG encoder applies the 2× output scale. */
export function tableImageLayout(rowCount: number, withBattles = false, gapCount = 0) {
  if (!Number.isInteger(rowCount) || rowCount < 1 || rowCount > 10) {
    throw new RangeError('表の画像は1〜10行で出力してください。')
  }
  if (!Number.isInteger(gapCount) || gapCount < 0 || gapCount > rowCount) {
    throw new RangeError('表の欠測区間の数を確認してください。')
  }
  const width = 960
  const margin = 20
  const tableWidth = width - margin * 2
  // The extra header level uses space from the title band, leaving the data rows and PNG size unchanged.
  const headerHeight = withBattles ? 56 : 40
  const top = 120 - headerHeight
  // A gap is a divider, not a match. Keep all ten matches, including when every one starts a segment.
  const gapHeight = 20
  const bodyHeight = Math.min(400, rowCount * 40 + gapCount * gapHeight)
  const rowHeight = (bodyHeight - gapCount * gapHeight) / rowCount
  const tableHeight = headerHeight + bodyHeight
  const widths = withBattles ? [108, 132, 56, 160, 108, 94, 92, 92, 78] : Array<number>(4).fill(tableWidth / 4)
  let left = 0
  const columns = widths.map(width => {
    const x = left
    left += width
    return { x, width }
  })
  return {
    width, height: top + tableHeight + margin,
    margin, top, tableWidth, tableHeight, rowHeight, gapHeight, headerHeight, columns,
    padding: withBattles ? 8 : 14, fontSize: 16, titleSize: 19, detailSize: 13,
  }
}

export function mrTableImageLayout(rows: readonly MrMatchRow[]) {
  const layout = tableImageLayout(rows.length, rows.some(row => row.battle), rows.filter(row => row.gapBefore).length)
  let top = layout.headerHeight
  const rowTops = rows.map(row => {
    if (row.gapBefore) top += layout.gapHeight
    const y = top
    top += layout.rowHeight
    return y
  })
  return { ...layout, rowTops }
}
