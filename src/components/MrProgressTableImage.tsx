import type { Ref } from 'react'
import {
  mrChangeColor, mrMatchCells, mrMatchColumns, mrMatchRangeLabel, type MrMatchRow, type MrProgressSeries,
} from '../lib/mrProgress'
import { tableImageLayout } from '../lib/tableImageLayout'

export function MrProgressTableImage({ series, rows, imageRef }: {
  series: MrProgressSeries
  rows: readonly MrMatchRow[]
  imageRef: Ref<SVGSVGElement>
}) {
  const { width, height, margin, top, tableWidth, tableHeight, rowHeight, padding, fontSize, titleSize, detailSize } =
    tableImageLayout(rows.length)
  const columnWidth = tableWidth / mrMatchColumns.length
  const title = 'ケンのMR推移'
  const source = series.isSample ? 'ランクマッチ（架空データ）' : 'ランクマッチ'
  const range = '表示範囲　' + mrMatchRangeLabel(series.firstMatch, series.firstMatch + series.values.length - 2)
  const page = '掲載試合　' + mrMatchRangeLabel(rows[0].match, rows.at(-1)!.match)

  return <svg ref={imageRef} width={width} height={height} viewBox={`0 0 ${width} ${height}`}
    role="img" aria-label={`${title}・${source}・${range}・${page}`}
    fontFamily="Yu Gothic, YuGothic, Hiragino Kaku Gothic ProN, system-ui, sans-serif"
    fontSize={fontSize} fill="#222" style={{ fontVariantNumeric: 'tabular-nums' }}>
    <rect width={width} height={height} fill="#fff" />
    <text x={width / 2} y={top / 2} dominantBaseline="central" textAnchor="middle"
      fontSize={titleSize} fontWeight="bold">{title}</text>
    <g fontSize={detailSize} fill="#444" dominantBaseline="central">
      <text x={margin} y={top / 2}>{source}</text>
      <text x={width - margin} y={top / 2 - 11} textAnchor="end">{range}</text>
      <text x={width - margin} y={top / 2 + 11} textAnchor="end">{page}</text>
    </g>
    <g transform={`translate(${margin} ${top})`}>
      <rect width={tableWidth} height={rowHeight} fill="#f7f7f7" />
      <rect width={columnWidth} height={tableHeight} fill="#f7f7f7" />
      <g stroke="#d6d6d6" fill="none">
        <rect width={tableWidth} height={tableHeight} />
        {mrMatchColumns.slice(1).map((name, i) =>
          <line key={name} x1={(i + 1) * columnWidth} x2={(i + 1) * columnWidth} y1={0} y2={tableHeight} />)}
        {rows.map((row, i) =>
          <line key={row.match} x1={0} x2={tableWidth} y1={(i + 1) * rowHeight} y2={(i + 1) * rowHeight} />)}
      </g>
      {[mrMatchColumns, ...rows.map(mrMatchCells)].map((cells, i) =>
        <g key={i} dominantBaseline="central" fontWeight={i === 0 ? 600 : 400}>
          {cells.map((cell, j) =>
            <text key={mrMatchColumns[j]} y={(i + 0.5) * rowHeight}
              x={j === 0 ? padding : (j + 1) * columnWidth - padding} textAnchor={j === 0 ? 'start' : 'end'}
              fill={i === 0 || j === 0 ? '#444' : j === 3 ? mrChangeColor(rows[i - 1].change) : '#222'}>
              {cell}
            </text>)}
        </g>)}
    </g>
  </svg>
}
