export type MrProgressSeries = {
  unit: 'MR' | 'LP'
  /** The first value is the rating before firstMatch, followed by one value per match. */
  values: readonly number[]
  firstMatch: number
  isSample: boolean
}

export const recentMatchCounts = [10, 100, 500] as const
export type MatchRange = 'all' | typeof recentMatchCounts[number] | { first: number; last: number }
export const matchNumber = new Intl.NumberFormat('ja-JP').format
export type MrHistory = Pick<MrProgressSeries, 'values' | 'isSample'>

export function mrMatchRangeLabel(first: number, last: number) {
  return first === last ? `${matchNumber(last)}戦目` : `${matchNumber(first)}〜${matchNumber(last)}戦目`
}

export const mrMatchColumns = ['試合', '試合前MR', '試合後MR', '増減（MR）'] as const
export type MrMatchRow = { match: number; before: number; after: number; change: number }

export function mrChangeColor(change: number) {
  return change > 0 ? '#14684e' : change < 0 ? '#af404a' : '#222'
}

export function mrMatchCells({ match, before, after, change }: MrMatchRow) {
  const sign = change > 0 ? '+' : change < 0 ? '−' : ''
  return [matchNumber(match) + '戦目', matchNumber(before), matchNumber(after), sign + matchNumber(Math.abs(change))]
}

/** Count pages back from the last match, so the newest ten always stay together. */
export function mrMatchPage({ firstMatch, values }: MrProgressSeries, requestedPage?: number) {
  const size = 10
  const count = values.length - 1
  const pages = Math.ceil(count / size)
  const page = Math.max(1, Math.min(requestedPage ?? pages, pages))
  const end = count - (pages - page) * size
  const rows: MrMatchRow[] = []
  for (let i = Math.max(0, end - size); i < end; i++) {
    const before = values[i], after = values[i + 1]
    rows.push({ match: firstMatch + i, before, after, change: after - before })
  }
  return { rows, page, pages }
}

// Reproduce the approved preview. All presets slice this same fictional record.
function sampleRatings(): number[] {
  let seed = 7321
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const ratings = [1500]
  const targets = [1458, 1492, 1465, 1538, 1550, 1515, 1574, 1580, 1542, 1608,
    1610, 1585, 1612, 1670, 1645, 1605, 1657, 1669, 1633, 1703]
  for (const target of targets) {
    for (let i = 0; i < 50; i++) {
      const previous = ratings.at(-1)!
      const step = 6 + Math.floor(random() * 5)
      const up = random() < 0.5 + Math.max(-0.19, Math.min(0.19, (target - previous) / 230))
      ratings.push(previous + (up ? step : -step))
    }
  }
  return ratings
}

export const sampleMrHistory: MrHistory = { values: sampleRatings(), isSample: true }

export function parseMrHistory(input: string, previous?: readonly number[]): number[] {
  const tokens = input.normalize('NFKC').trim().split(/\s+/)
  if (!previous && tokens.length < 2) throw new Error('開始時のMRと、1試合以上の対戦後MRを入力してください。')
  const ratings = tokens.map((token, index) => {
    if (!/^(?:\d{1,4}|\d,\d{3})$/.test(token)) {
      throw new Error(`${index + 1}番目のMRを確認してください。数値は空白か改行で区切ります。`)
    }
    return Number(token.replace(',', ''))
  })
  return previous ? [...previous, ...ratings] : ratings
}

export function resolveMatchRange(range: MatchRange, total: number) {
  if (range === 'all') return { first: 1, last: total }
  if (typeof range === 'number') return { first: Math.max(1, total - range + 1), last: total }
  return range
}

export function editMatchRange(range: { first: number; last: number }, field: 'first' | 'last', value: number, total: number) {
  if (!Number.isInteger(value)) return range
  const match = Math.min(total, Math.max(1, value))
  return field === 'first'
    ? { first: match, last: Math.max(match, range.last) }
    : { first: Math.min(match, range.first), last: match }
}

export function selectMrSeries(history: MrHistory, range: MatchRange): MrProgressSeries {
  const { first, last } = resolveMatchRange(range, history.values.length - 1)
  return {
    unit: 'MR',
    values: history.values.slice(first - 1, last + 1),
    firstMatch: first,
    isSample: history.isSample,
  }
}
