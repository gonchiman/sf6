import { parseBattleFile, type BattleFighter, type BattleMatch } from './mrBattleLog.ts'
import type { MrGap, MrRecord, MrStore, MrTarget } from './mrHistoryFile.ts'

export type MrProgressSeries = {
  unit: 'MR' | 'LP'
  characterName?: string
  /** The first value is the rating before firstMatch, followed by one value per match. */
  values: readonly number[]
  /** Breaks in this range, using absolute record numbers. */
  gaps?: readonly MrGap[]
  hasGaps?: boolean
  /** One detail per match, beginning at values[0]. Manually appended ratings can have no detail. */
  battles?: readonly BattleMatch[]
  firstMatch: number
  isSample: boolean
}

export const recentMatchCounts = [10, 100, 500] as const
export type MatchRange = 'all' | typeof recentMatchCounts[number] | { first: number; last: number }
export const matchNumber = new Intl.NumberFormat('ja-JP').format
export type MrHistory = Pick<MrProgressSeries, 'values' | 'isSample' | 'battles' | 'gaps'> & { battleError?: string }

export async function savedMrHistory(values: readonly number[], store: MrStore, target?: MrTarget,
  gaps: readonly MrGap[] = []): Promise<MrHistory> {
  const history = { values, isSample: false, ...(gaps.length > 0 && { gaps }) }
  if (!target || !store.readBattles) return history
  try {
    const content = await store.readBattles()
    if (content === null) return history
    const { matches } = parseBattleFile(content, target)
    // MR can repeat. Only accept the entire log at its original positions, never guess an offset.
    const starts = new Map(gaps.map(gap => [gap.match, gap.before]))
    if (matches.some((m, i) => !!m.gapBefore !== starts.has(i + 1) ||
      m.player.mr !== (starts.get(i + 1) ?? values[i]) || m.mrAfter !== values[i + 1])) {
      return { ...history, battleError: '対戦履歴とMR記録が一致しないため、MRのみ表示しています。' }
    }
    return { ...history, battles: matches }
  } catch {
    return { ...history, battleError: '対戦履歴を読み込めなかったため、MRのみ表示しています。' }
  }
}

export function mrMatchRangeLabel(first: number, last: number) {
  return first === last ? `${matchNumber(last)}戦目` : `${matchNumber(first)}〜${matchNumber(last)}戦目`
}

export const mrMatchColumns = ['試合', '試合前MR', '試合後MR', '増減（MR）'] as const
export type MrMatchRow = { match: number; before: number; after: number; change: number; battle?: BattleMatch; gapBefore?: true }

export function mrBattlePeriod(battles: readonly BattleMatch[]) {
  if (!battles.length) return ''
  const date = (match: BattleMatch) => match.playedAt.slice(0, 10).replaceAll('-', '/')
  const first = date(battles[0]), last = date(battles.at(-1)!)
  return (first === last ? first : first + '〜' + last) + '（日本時間）'
}

export function mrBattleHeaders(characterName: string) {
  return {
    base: ['試合', '対戦日時', '勝敗'],
    opponent: '対戦相手', rating: characterName + 'のMR',
    columns: ['キャラ', '操作', '試合前MR', '試合前', '試合後', '増減'],
  }
}

export const mrControlLabel = (control: BattleFighter['control']) => control === 'classic' ? 'クラシック' : 'モダン'
const resultLabels = { win: '勝', loss: '負', draw: '引分' }

export function mrBattleCells(row: MrMatchRow): string[] {
  const [match, ...ratings] = mrMatchCells(row)
  const b = row.battle
  if (!b) return [match, '未取得', '—', '—', '—', '—', ...ratings]
  // The validated timestamp is always in JST, independent of the browser timezone.
  const played = b.playedAt.slice(5, 16).replace('-', '/').replace('T', ' ')
  return [match, played, resultLabels[b.result], b.opponent.character,
    mrControlLabel(b.opponent.control), matchNumber(b.opponent.mr), ...ratings]
}

export function mrChangeColor(change: number) {
  return change > 0 ? '#14684e' : change < 0 ? '#af404a' : '#222'
}

export function mrMatchCells({ match, before, after, change }: MrMatchRow) {
  const sign = change > 0 ? '+' : change < 0 ? '−' : ''
  return [matchNumber(match) + '戦目', matchNumber(before), matchNumber(after), sign + matchNumber(Math.abs(change))]
}

/** Count pages back from the last match, so the newest ten always stay together. */
export function mrMatchPage({ firstMatch, values, battles, gaps }: MrProgressSeries, requestedPage?: number) {
  const size = 10
  const count = values.length - 1
  const pages = Math.ceil(count / size)
  const page = Math.max(1, Math.min(requestedPage ?? pages, pages))
  const end = count - (pages - page) * size
  const rows: MrMatchRow[] = []
  const starts = new Map(gaps?.map(gap => [gap.match, gap.before]))
  for (let i = Math.max(0, end - size); i < end; i++) {
    const match = firstMatch + i
    const before = starts.get(match) ?? values[i], after = values[i + 1]
    const battle = battles?.[i]
    rows.push({ match, before, after, change: after - before, ...(battle && { battle }),
      ...(starts.has(match) && { gapBefore: true }) })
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

/** Keep the opening MR of every segment visible and editable, even without the detail file. */
export function formatMrInput({ values, gaps }: Pick<MrHistory, 'values' | 'gaps'>) {
  if (!gaps?.length) return values.join(' ')
  const parts: string[] = []
  let start = 0
  for (const gap of gaps) {
    parts.push(values.slice(start, gap.match).join(' '), '\n欠測\n', String(gap.before), ' ')
    start = gap.match
  }
  parts.push(values.slice(start).join(' '))
  return parts.join('')
}

export function parseMrInput(input: string, previous?: MrHistory, restart = false): MrRecord {
  const ranges = input.split('欠測')
  const gaps = previous?.gaps?.slice() ?? []
  const values = previous && restart ? [...previous.values] : parseMrHistory(ranges.shift()!, previous?.values)
  for (const range of ranges) {
    const [before, ...after] = parseMrHistory(range)
    gaps.push({ match: values.length, before })
    for (const rating of after) values.push(rating)
  }
  return { values, gaps }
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
  const gaps = history.gaps?.filter(gap => gap.match >= first && gap.match <= last)
  const values = history.values.slice(first - 1, last + 1)
  if (gaps?.[0]?.match === first) values[0] = gaps[0].before
  return {
    unit: 'MR',
    values,
    ...(history.gaps?.length && { hasGaps: true, gaps }),
    ...(history.battles && { battles: history.battles.slice(first - 1, last) }),
    firstMatch: first,
    isSample: history.isSample,
  }
}
