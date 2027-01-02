import { useRef, useState, type Ref } from 'react'
import { chartTextWidth } from '../lib/chartTextWidth'
import { timestampLabel } from '../lib/dateTime'
import { saveChartPng } from '../lib/saveChartPng'
import type { SteamHomeGame } from '../lib/steamHome'
import { getSteamPlayerCountJstDate, resolveSteamPlayerCountTimeWindow, steamTrendSegments } from '../lib/steamPlayerCount'
import { steamPlayerCountPeopleAxis } from '../lib/steamPlayerCountChartAxis'
import { steamPlayerCountGameLabel, steamPlayerCountGameStyle } from '../lib/steamPlayerCountGameColors'
import { SeriesMarker } from './CharacterSeriesKey'
import { ElementLocationCopyButton } from './ElementLocationCopyButton'
import { steamPlayerCountNumber, useChartWidth } from './SteamPlayerCountCharts'

const clock = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const day = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric' })
const trendTitle = '観測推移'
const period = '直近24時間'
type TrendProps = { item: SteamHomeGame; now: Date }

/** Use the same 24-hour window for display and export, including missing slots at either end. */
function TrendPlot({ item, now, width, imageRef }: TrendProps & { width: number; imageRef?: Ref<SVGSVGElement> }) {
  const { observations, game } = item
  const exporting = !!imageRef
  const height = exporting ? 540 : 208
  const { color, marker, dashArray } = steamPlayerCountGameStyle(game.appId)
  const name = steamPlayerCountGameLabel(game.appId)
  const window = resolveSteamPlayerCountTimeWindow('24h', now)!
  const start = Date.parse(window.from), end = Date.parse(window.to)
  const { ticks, maximum } = steamPlayerCountPeopleAxis(observations.map(o => o.playerCount))
  const margin = exporting ? 16 : 2
  const left = margin + chartTextWidth(steamPlayerCountNumber(maximum)) + 12
  const right = width - margin - 5, top = exporting ? 70 : 25, bottom = height - (exporting ? 68 : 48)
  const x = (time: number) => left + (time - start) / (end - start) * (right - left)
  const y = (count: number) => bottom - count / maximum * (bottom - top)
  const points = observations.map(row => {
    const time = Date.parse(row.observedAt)
    return { time, x: x(time), y: y(row.playerCount) }
  })
  const segments = steamTrendSegments(points)
  const intervals = exporting ? 8 : right - left < 260 ? 2 : 4
  const last = points.at(-1)
  return <svg ref={imageRef} width={width} height={height} viewBox={`0 0 ${width} ${height}`}
    role="img" aria-label={`${name}のSteam同時接続数・${period}（JST）`}
    fontFamily="Yu Gothic, YuGothic, Hiragino Kaku Gothic ProN, system-ui, sans-serif" fontSize={11} fill="#555">
    {!exporting && <desc>{observations.map(o => `${timestampLabel(o.observedAt)} ${steamPlayerCountNumber(o.playerCount)}人`).join('、')}</desc>}
    {exporting && <g>
      <line x1={16} y1={23} x2={34} y2={23} stroke={color} strokeDasharray={dashArray} strokeWidth={2} />
      <SeriesMarker shape={marker} x={25} y={23} color={color} size={3} />
      <text x={39} y={27} fontSize={10}>{name}</text>
      <text x={width / 2} y={29} textAnchor="middle" fill="#222" fontSize={17} fontWeight="bold">Steam同時接続数の観測推移</text>
      <text x={width - margin} y={22} textAnchor="end">{period}（JST）</text>
      <text x={width - margin} y={40} textAnchor="end">{timestampLabel(window.from).replace(' JST', '')} ～ {timestampLabel(window.to).replace(' JST', '')}</text>
    </g>}
    <text x={margin} y={top - 12} fontWeight="bold" fontSize={12} fill="#444">同時接続数（人）</text>
    {ticks.map(value => <g key={value}>
      <line x1={left} x2={right} y1={y(value)} y2={y(value)} stroke={value === 0 ? '#b6bfc9' : '#e3e7eb'} />
      <text x={left - 8} y={y(value) + 4} textAnchor="end">{steamPlayerCountNumber(value)}</text>
    </g>)}
    {segments.map(segment => segment.length === 1
      ? <SeriesMarker key={segment[0].time} shape={marker} x={segment[0].x} y={segment[0].y} size={3} color={color} />
      : <polyline key={segment[0].time} fill="none" stroke={color} strokeWidth={2} strokeDasharray={dashArray}
        strokeLinejoin="round" strokeLinecap="round" points={segment.map(p => `${p.x},${p.y}`).join(' ')} />)}
    {last && segments.at(-1)!.length > 1 && <SeriesMarker shape={marker} x={last.x} y={last.y} color={color} size={3} />}
    {Array.from({ length: intervals + 1 }, (_, i) => {
      const time = start + (end - start) * i / intervals
      const anchor = i === 0 ? 'start' : i === intervals ? 'end' : 'middle'
      return <g key={i}>
        <text x={x(time)} y={bottom + 17} textAnchor={anchor}>{clock.format(time)}</text>
        {(i === 0 || i === intervals) && <text x={x(time)} y={bottom + 32} textAnchor={anchor}>{day.format(time)}</text>}
      </g>
    })}
    <text x={(left + right) / 2} y={height - (exporting ? 14 : 6)} textAnchor="middle" fontWeight="bold" fontSize={12} fill="#444">取得日時（JST）</text>
  </svg>
}

export function SteamHomeTrend({ item, now, parentLocation }: TrendProps & { parentLocation: readonly string[] }) {
  const name = steamPlayerCountGameLabel(item.game.appId)
  const available = item.observations.length > 0
  const imageRef = useRef<SVGSVGElement>(null)
  const { ref, width } = useChartWidth(available)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const empty = item.status === 'loading' ? '読込中…' : item.status === 'error' ? '読込失敗' : '直近24時間の観測がありません'
  async function save() {
    if (!imageRef.current || saving) return
    const { from, to } = resolveSteamPlayerCountTimeWindow('24h', now)!
    const date = (value: string) => getSteamPlayerCountJstDate(value) + '_' + clock.format(Date.parse(value)).replace(':', '')
    setSaving(true)
    setFailed(false)
    try {
      await saveChartPng(imageRef.current, `${name}_Steam同時接続数_${date(from)}～${date(to)}JST_幅1920px_比率16x9.png`)
    } catch { setFailed(true) }
    finally { setSaving(false) }
  }
  return <section id="steam-home-trend" className="steam-home-trend" aria-labelledby="steam-home-trend-title">
    <div className="steam-home-trend-heading">
      <h3 id="steam-home-trend-title">{trendTitle}<span>{period}</span></h3>
      <button type="button" className="output-icon-button" disabled={!available || saving} aria-busy={saving}
        aria-label="画像を保存" onClick={save}>
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
          strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
        </svg>
      </button>
      <ElementLocationCopyButton segments={[...parentLocation, trendTitle]} />
    </div>
    {failed && <div role="alert" className="steam-home-warning">画像を保存できませんでした。</div>}
    {available ? <>
      <div className="steam-home-plot" ref={ref}><TrendPlot item={item} now={now} width={width} /></div>
      <div hidden><TrendPlot item={item} now={now} width={960} imageRef={imageRef} /></div>
    </> : <div role="status" className="steam-home-empty">{empty}</div>}
  </section>
}
