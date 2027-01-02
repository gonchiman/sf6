import type { Ref } from 'react'
import {
  mrBattleCells, mrBattleHeaders, mrBattlePeriod, mrChangeColor, mrMatchCells, mrMatchColumns, mrMatchRangeLabel,
  type MrMatchRow, type MrProgressSeries,
} from '../lib/mrProgress'
import { mrTableImageLayout } from '../lib/tableImageLayout'

export function MrProgressTableImage({ series, rows, imageRef }: {
  series: MrProgressSeries
  rows: readonly MrMatchRow[]
  imageRef: Ref<SVGSVGElement>
}) {
  const character = series.characterName ?? 'ケン'
  const battles = rows.flatMap(row => row.battle ?? [])
  const groups = battles.length ? mrBattleHeaders(character) : undefined
  const { width, height, margin, top, tableWidth, tableHeight, rowHeight, padding, fontSize, titleSize, detailSize,
    columns, headerHeight, gapHeight, rowTops } = mrTableImageLayout(rows)
  const labels = groups ? [...groups.base, ...groups.columns] : mrMatchColumns
  const title = `${character}のMR推移`
  const source = series.isSample ? 'ランクマッチ（架空データ）' : 'ランクマッチ'
  const range = (series.hasGaps ? '記録範囲　' : '表示範囲　') + mrMatchRangeLabel(series.firstMatch, series.firstMatch + series.values.length - 2)
  const page = (series.hasGaps ? '掲載記録　' : '掲載試合　') + mrMatchRangeLabel(rows[0].match, rows.at(-1)!.match)
  const align = (i: number, header = false) => {
    const { x, width } = columns[i]
    if (groups && (header || i === 1 || i === 2 || i === 4)) return { x: x + width / 2, textAnchor: 'middle' } as const
    if (i === 0 || groups && i === 3) return { x: x + padding, textAnchor: 'start' } as const
    return { x: x + width - padding, textAnchor: 'end' } as const
  }

  return <svg ref={imageRef} width={width} height={height} viewBox={`0 0 ${width} ${height}`}
    role="img" aria-label={`${title}・${source}・${range}・${page}`}
    fontFamily="Yu Gothic, YuGothic, Hiragino Kaku Gothic ProN, system-ui, sans-serif"
    fontSize={fontSize} fill="#222" style={{ fontVariantNumeric: 'tabular-nums' }}>
    <rect width={width} height={height} fill="#fff" />
    <text x={width / 2} y={top / 2} dominantBaseline="central" textAnchor="middle"
      fontSize={titleSize} fontWeight="bold">{title}</text>
    <g fontSize={detailSize} fill="#444" dominantBaseline="central">
      <text x={margin} y={top / 2 - (groups ? 11 : 0)}>{groups ? source + '　Buckler' : source}</text>
      {groups && <text x={margin} y={top / 2 + 11}>{mrBattlePeriod(battles)}</text>}
      <text x={width - margin} y={top / 2 - 11} textAnchor="end">{range}</text>
      <text x={width - margin} y={top / 2 + 11} textAnchor="end">{page}</text>
    </g>
    <g transform={`translate(${margin} ${top})`}>
      <rect width={tableWidth} height={headerHeight} fill="#f7f7f7" />
      <rect width={columns[0].width} height={tableHeight} fill="#f7f7f7" />
      {groups && <rect x={columns[3].x} width={tableWidth - columns[3].x} height={headerHeight / 2} fill="#e8edf3" />}
      <g stroke="#d6d6d6" fill="none">
        <rect width={tableWidth} height={tableHeight} />
        {columns.map(({ x }, i) => i > 0 &&
          <line key={x} x1={x} x2={x} y1={groups && i > 3 && i !== 6 ? headerHeight / 2 : 0} y2={tableHeight} />)}
        {groups && <line x1={columns[3].x} x2={tableWidth} y1={headerHeight / 2} y2={headerHeight / 2} />}
      </g>
      <g dominantBaseline="central" fontWeight={600} fill="#444">
        {groups && <g textAnchor="middle">
          <text x={(columns[3].x + columns[6].x) / 2} y={headerHeight / 4}>{groups.opponent}</text>
          <text x={(columns[6].x + tableWidth) / 2} y={headerHeight / 4}>{groups.rating}</text>
        </g>}
        {labels.map((label, i) => <text key={i} {...align(i, true)}
          y={groups && i >= 3 ? headerHeight * 0.75 : headerHeight / 2}>{label}</text>)}
      </g>
      {rows.map((row, i) =>
        <g key={row.match} transform={`translate(0 ${rowTops[i]})`} dominantBaseline="central">
          {row.gapBefore ? <>
            <rect y={-gapHeight} width={tableWidth} height={gapHeight} fill="#e8edf3" stroke="#d6d6d6" />
            <text x={tableWidth / 2} y={-gapHeight / 2} textAnchor="middle" fontSize={detailSize} fontWeight={600} fill="#546274">欠測</text>
          </> : <line x2={tableWidth} stroke="#d6d6d6" />}
          {(groups ? mrBattleCells(row) : mrMatchCells(row)).map((cell, j) =>
            <text key={j} y={rowHeight / 2} {...align(j)}
              fill={j === 0 ? '#444' : j === columns.length - 1 ? mrChangeColor(row.change) : '#222'}>
              {cell}
            </text>)}
        </g>)}
    </g>
  </svg>
}
