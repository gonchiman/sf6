import type { Ref } from 'react'
import { matchNumber, mrMatchRangeLabel, type MrProgressSeries } from '../lib/mrProgress'
import { mrProgressPlot } from '../lib/mrProgressAxis'

type Props = { series: MrProgressSeries; width: number; imageRef?: Ref<SVGSVGElement> }

export function matchRangeLabel({ firstMatch, values }: MrProgressSeries) {
  return mrMatchRangeLabel(firstMatch, firstMatch + values.length - 2)
}

export function MrProgressChart({ series, width, imageRef }: Props) {
  const { values, isSample, unit } = series
  const exporting = !!imageRef
  const { height, left, right, top, bottom, x, y, xTicks, yTicks, segments, markers, strokeWidth } =
    mrProgressPlot(series, width, exporting)
  const title = `${series.characterName ?? 'ケン'}の${unit}推移`
  const range = matchRangeLabel(series)
  const axis = series.hasGaps || markers.length ? '記録試合数（戦）' : '通算試合数（戦）'
  const gaps = markers.length ? `・欠測${matchNumber(markers.length)}か所` : ''
  const source = isSample ? 'ランクマッチ（架空データ）' : 'ランクマッチ'
  return <svg ref={imageRef} width={width} height={height} viewBox={`0 0 ${width} ${height}`}
    role="img" aria-label={`${title}・${source}・${range}${gaps}`}
    fontFamily="Yu Gothic, YuGothic, Hiragino Kaku Gothic ProN, system-ui, sans-serif"
    fontSize={exporting || width < 435 ? 11 : 12} fill="#555" style={{ fontVariantNumeric: 'tabular-nums' }}>
    {!exporting && <desc>開始時 {matchNumber(values[0])}、終了時 {matchNumber(values.at(-1)!)}。試合ごとの値は表で確認できます。</desc>}
    {exporting && <g>
      <text x={width / 2} y={29} textAnchor="middle" fill="#222" fontSize={17} fontWeight="bold">{title}</text>
      <text x={width - 16} y={22} textAnchor="end" fill="#666">{source}</text>
      <text x={width - 16} y={40} textAnchor="end" fill="#666">{range}</text>
    </g>}
    <text x={left - 10} y={top - 14} textAnchor="end" fontSize={12} fontWeight="bold" fill="#444">{unit}</text>
    {yTicks.map(value => <g key={value}>
      <line x1={left} x2={right} y1={y(value)} y2={y(value)} stroke={value === yTicks[0] ? '#b6bfc9' : '#e3e7eb'} />
      <text x={left - 10} y={y(value) + 4} textAnchor="end">{matchNumber(value)}</text>
    </g>)}
    {xTicks.map(value => <text key={value} x={x(value)} y={bottom + 19} textAnchor="middle">{matchNumber(value)}</text>)}
    <text x={(left + right) / 2} y={height - (exporting ? 14 : 8)} textAnchor="middle"
      fontSize={12} fontWeight="bold" fill="#444">{axis}</text>
    {markers.map(marker => <g key={marker.match}>
      <line x1={marker.x} x2={marker.x} y1={top - 6} y2={bottom} stroke="#8795a6" strokeDasharray="4 4" />
      {marker.label && <text x={Math.max(left + 8, marker.x)} y={top - 12} textAnchor="middle" fill="#546274">欠測</text>}
    </g>)}
    {segments.map((points, i) => <polyline key={i} points={points} fill="none" stroke="#1767cf" strokeWidth={strokeWidth}
      strokeLinejoin="round" strokeLinecap="round" />)}
  </svg>
}
