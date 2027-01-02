import { chartTextWidth } from './chartTextWidth.ts'
import { matchNumber, type MrProgressSeries } from './mrProgress.ts'

function integerStep(target: number): number {
  const scale = 10 ** Math.floor(Math.log10(Math.max(1, target)))
  return [1, 2, 2.5, 5, 10].map(n => n * scale).find(step => Number.isInteger(step) && step >= target)!
}

function ratingTicks(values: readonly number[]) {
  let min = values[0], max = min
  for (const value of values) {
    min = Math.min(min, value)
    max = Math.max(max, value)
  }
  const step = integerStep((max - min) / 6.5)
  const low = Math.max(0, Math.floor(min / step - 0.14) * step)
  const high = Math.ceil(max / step + 0.14) * step
  return Array.from({ length: (high - low) / step + 1 }, (_, i) => low + step * i)
}

/** values[0] is the rating just before firstMatch. Only thin tick labels, never matches. */
export function mrProgressPlot({ values, firstMatch, gaps = [] }: Pick<MrProgressSeries, 'values' | 'firstMatch' | 'gaps'>,
  width: number, exporting = false) {
  const small = width < 435
  const height = exporting ? 540 : small ? 274 : Math.min(366, Math.max(296, Math.round(width * .396)))
  const origin = firstMatch - 1, count = values.length - 1, end = origin + count
  const yTicks = ratingTicks(gaps.length ? [...values, ...gaps.map(g => g.before)] : values)
  const low = yTicks[0], high = yTicks.at(-1)!
  const margin = exporting ? 16 : 0
  const xLabelWidth = chartTextWidth(matchNumber(end))
  const left = margin + Math.max(small ? 45 : 59, chartTextWidth(matchNumber(high)) + 12)
  const right = width - margin - Math.max(small ? 19 : 25, xLabelWidth / 2 + 2)
  const top = exporting ? 70 : 31, bottom = height - (exporting ? 64 : 52)
  const y = (rating: number) => bottom - (rating - low) / (high - low) * (bottom - top)

  // A break has a small visual gutter, never an estimated number of matches.
  const gutter = Math.min(16, (right - left) / (4 * Math.max(1, gaps.length)))
  const span = right - left - gaps.length * gutter
  const point = (x: number, rating: number) => `${x.toFixed(2)},${y(rating).toFixed(2)}`
  const positions = [left]
  const markers: { match: number; x: number; label: boolean }[] = []
  const segments: string[] = []
  let points = [point(left, values[0])]
  let lastLabel = -Infinity
  for (let i = 1; i <= count; i++) {
    const gap = gaps[markers.length]
    if (gap?.match === origin + i) {
      const center = positions[i - 1] + gutter / 2
      const label = center - lastLabel >= 36
      if (label) lastLabel = center
      markers.push({ match: gap.match, x: center, label })
      if (i === 1) positions[0] += gutter
      else segments.push(points.join(' '))
      points = [point(center + gutter / 2, gap.before)]
    }
    const position = left + i / count * span + markers.length * gutter
    positions.push(position)
    points.push(point(position, values[i]))
  }
  segments.push(points.join(' '))
  const x = (match: number) => positions[match - origin]

  // Custom bounds can fall next to a round tick. Keep both bounds visible first.
  const gap = Math.max(49, xLabelWidth + 12)
  const slots = Math.max(1, Math.min(10, Math.floor(span / gap)))
  const step = integerStep(count / slots)
  const xTicks = [origin]
  for (let match = Math.ceil(firstMatch / step) * step; match < end; match += step) {
    if (x(match) - x(origin) >= xLabelWidth + 6 && right - x(match) >= xLabelWidth + 6) xTicks.push(match)
  }
  xTicks.push(end)
  const strokeWidth = 1.9 * Math.min(1.15, .67 + .24 * span / count)
  return { height, left, right, top, bottom, x, y, xTicks, yTicks, segments, markers, strokeWidth }
}
