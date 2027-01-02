/** Intrinsic SVG dimensions. Only the PNG encoder applies the 2× output scale. */
export function tableImageLayout(rowCount: number) {
  if (!Number.isInteger(rowCount) || rowCount < 1 || rowCount > 10) {
    throw new RangeError('表の画像は1〜10行で出力してください。')
  }
  const width = 960
  const margin = 20
  const top = 80
  const rowHeight = 40
  const tableHeight = (rowCount + 1) * rowHeight
  return {
    width, height: top + tableHeight + margin,
    margin, top, tableWidth: width - margin * 2, tableHeight, rowHeight,
    padding: 14, fontSize: 16, titleSize: 19, detailSize: 13,
  }
}
