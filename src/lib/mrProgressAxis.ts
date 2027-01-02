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
export function mrProgressPlot({ values, firstMatch }: Pick<MrProgressSeries, 'values' | 'firstMatch'>,
  width: number, exporting = false) {
  const small = width < 435
  const height = exporting ? 540 : small ? 274 : Math.min(366, Math.max(296, Math.round(width * .396)))
  const origin = firstMatch - 1, count = values.length - 1, end = origin + count
  const yTicks = ratingTicks(values)
  const low = yTicks[0], high = yTicks.at(-1)!
  const margin = exporting ? 16 : 0
  const xLabelWidth = chartTextWidth(matchNumber(end))
  const left = margin + Math.max(small ? 45 : 59, chartTextWidth(matchNumber(high)) + 12)
  const right = width - margin - Math.max(small ? 19 : 25, xLabelWidth / 2 + 2)
  const top = exporting ? 70 : 31, bottom = height - (exporting ? 64 : 52)
  const x = (match: number) => left + (match - origin) / count * (right - left)
  const y = (rating: number) => bottom - (rating - low) / (high - low) * (bottom - top)

  // Custom bounds can fall next to a round tick. Keep both bounds visible first.
  const gap = Math.max(49, xLabelWidth + 12)
  const slots = Math.max(1, Math.min(10, Math.floor((right - left) / gap)))
  const step = integerStep(count / slots)
  const xTicks = [origin]
  for (let match = Math.ceil(firstMatch / step) * step; match < end; match += step) {
    if (x(match) - left >= xLabelWidth + 6 && right - x(match) >= xLabelWidth + 6) xTicks.push(match)
  }
  xTicks.push(end)
  const points = values.map((v, i) => `${x(origin + i).toFixed(2)},${y(v).toFixed(2)}`).join(' ')
  const strokeWidth = 1.9 * Math.min(1.15, .67 + .24 * (right - left) / count)
  return { height, left, right, top, bottom, x, y, xTicks, yTicks, points, strokeWidth }
}
