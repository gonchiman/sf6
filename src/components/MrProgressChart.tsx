import type { Ref } from 'react'
import { matchNumber, type MrProgressSeries } from '../lib/mrProgress'
import { mrProgressPlot } from '../lib/mrProgressAxis'

type Props = { series: MrProgressSeries; width: number; imageRef?: Ref<SVGSVGElement> }

export function matchRangeLabel({ firstMatch, values }: MrProgressSeries) {
  const last = firstMatch + values.length - 2
  return firstMatch === last ? `${matchNumber(last)}戦目` : `${matchNumber(firstMatch)}〜${matchNumber(last)}戦目`
}

export function MrProgressChart({ series, width, imageRef }: Props) {
  const { firstMatch, values, isSample, unit } = series
  const exporting = !!imageRef
  const { height, left, right, top, bottom, x, y, xTicks, yTicks, points, strokeWidth } =
    mrProgressPlot(series, width, exporting)
  const title = `ケンの${unit}推移`
  const range = matchRangeLabel(series)
  const source = isSample ? 'ランクマッチ（架空データ）' : 'ランクマッチ'
  return <svg ref={imageRef} width={width} height={height} viewBox={`0 0 ${width} ${height}`}
    role="img" aria-label={`${title}・${source}・${range}`}
    fontFamily="Yu Gothic, YuGothic, Hiragino Kaku Gothic ProN, system-ui, sans-serif"
    fontSize={exporting || width < 435 ? 11 : 12} fill="#555" style={{ fontVariantNumeric: 'tabular-nums' }}>
    {!exporting && <desc>{values.map((v, i) => `${i === 0 ? '開始時' : matchNumber(firstMatch + i - 1) + '戦目'} ${matchNumber(v)}`).join('、')}</desc>}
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
      fontSize={12} fontWeight="bold" fill="#444">通算試合数（戦）</text>
    <polyline points={points} fill="none" stroke="#1767cf" strokeWidth={strokeWidth}
      strokeLinejoin="round" strokeLinecap="round" />
  </svg>
}
