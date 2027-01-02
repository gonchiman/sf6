import { isMrRating, isMrTarget, MR_BATTLE_FILE_MAX_BYTES, mrCharacters, MrStorageError, type MrGap, type MrTarget } from './mrHistoryFile.ts'

export type BattleFighter = {
  name: string
  character: string
  control: 'classic' | 'modern'
  rank: string
  platform: string
  mr: number
}

export type BattleMatch = {
  /** No verified link from the preceding recorded match. Never a count of missed games. */
  gapBefore?: true
  playedAt: string
  observedAt: string
  mode: 'ranked'
  result: 'win' | 'loss' | 'draw'
  side: 'left' | 'right'
  replayViews: number
  player: BattleFighter
  opponent: BattleFighter
  mrAfter: number
}

export type BattleLog = MrTarget & {
  schemaVersion: 1 | 2
  source: string
  matches: BattleMatch[]
}

function exact(value: unknown, fields: string[]): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key))
}

function fighter(value: unknown): value is BattleFighter {
  return exact(value, ['name', 'character', 'control', 'rank', 'platform', 'mr']) &&
    [value.name, value.character, value.rank, value.platform].every(field =>
      typeof field === 'string' && field.length <= 128 && field.trim() && !/[\x00-\x1f\x7f]/.test(field)) &&
    (value.control === 'classic' || value.control === 'modern') && isMrRating(value.mr)
}

function validDate(utc: string) {
  return Number.isFinite(Date.parse(utc)) && new Date(utc).toISOString() === utc
}

const matchFields = ['playedAt', 'observedAt', 'mode', 'result', 'side', 'replayViews', 'player', 'opponent', 'mrAfter']
const gapMatchFields = [...matchFields, 'gapBefore']

function match(value: unknown, character: string): value is BattleMatch {
  if (!exact(value, matchFields) && !(exact(value, gapMatchFields) && value.gapBefore === true)) return false
  const { playedAt, observedAt, mode, result, side, replayViews, player, opponent, mrAfter } = value
  return typeof playedAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d\d:\d\d\+09:00$/.test(playedAt) &&
    validDate(playedAt.slice(0, 16) + ':00.000Z') &&
    typeof observedAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d\.\d{3}Z$/.test(observedAt) &&
    validDate(observedAt) && Date.parse(playedAt) <= Date.parse(observedAt) &&
    mode === 'ranked' && (side === 'left' || side === 'right') &&
    typeof replayViews === 'number' && Number.isSafeInteger(replayViews) && replayViews >= 0 &&
    fighter(player) && player.character === character && fighter(opponent) && isMrRating(mrAfter) &&
    (result === 'win' ? mrAfter > player.mr : result === 'loss' ? mrAfter < player.mr : result === 'draw' && mrAfter === player.mr)
}

// The list has minute precision and no replay ID. Do not use changing display names as IDs.
function key(row: BattleMatch) {
  return JSON.stringify([row.playedAt, row.player.mr, row.opponent.mr, row.opponent.character, row.side])
}

function sameFighter(a: BattleFighter, b: BattleFighter) {
  return a.character === b.character && a.control === b.control && a.mr === b.mr && a.rank === b.rank
}

function reconcile(a: BattleMatch, b: BattleMatch, gapBefore?: true): BattleMatch {
  if (a.playedAt !== b.playedAt || a.side !== b.side || a.mrAfter !== b.mrAfter || a.result !== b.result ||
      !sameFighter(a.player, b.player) || !sameFighter(a.opponent, b.opponent)) {
    throw new Error('重複範囲の試合内容または順序が一致しません。')
  }
  // The latest observation supplies the display names, platform labels and view count.
  // Continuity depends on the preceding matches, independently of the observation date.
  const useA = a.observedAt === b.observedAt ? a.replayViews >= b.replayViews : a.observedAt > b.observedAt
  const row = { ...(useA ? a : b) }
  if (gapBefore) row.gapBefore = true
  else delete row.gapBefore
  return row
}

export function parseBattleLog(input: unknown): BattleLog {
  if (!exact(input, ['schemaVersion', 'playerId', 'character', 'source', 'matches'])) throw new Error('対戦履歴の形式が不正です。')
  const target = { playerId: input.playerId, character: input.character }
  if (!isMrTarget(target) || (input.schemaVersion !== 1 && input.schemaVersion !== 2) ||
      input.source !== `https://www.streetfighter.com/6/buckler/ja-jp/profile/${target.playerId}/battlelog/rank` ||
      !Array.isArray(input.matches) || !input.matches.length) throw new Error('対戦履歴の対象・版・出典・件数を確認してください。')

  const matches: BattleMatch[] = []
  const seen = new Set<string>()
  for (const [index, row] of input.matches.entries()) {
    if (!match(row, mrCharacters[target.character])) throw new Error(`${index + 1}件目の対戦データが不正です。`)
    const last = matches.at(-1)
    if (row.gapBefore && (input.schemaVersion !== 2 || !last || row.playedAt <= last.playedAt)) {
      throw new Error(`${index + 1}件目の欠測位置を確認してください。`)
    }
    const id = key(row)
    if (last && key(last) === id) {
      matches[matches.length - 1] = reconcile(last, row, last.gapBefore)
      continue
    }
    if (seen.has(id) || last && (row.playedAt < last.playedAt || !row.gapBefore && row.player.mr !== last.mrAfter)) {
      throw new Error(`${index + 1}件目の重複・試合順・MRのつながりを確認してください。`)
    }
    seen.add(id)
    matches.push(row)
  }
  if (input.schemaVersion === 2 && !matches.some(row => row.gapBefore)) throw new Error('対戦履歴に欠測位置がありません。')
  return { schemaVersion: input.schemaVersion, ...target, source: input.source, matches }
}

export function battleRatings(log: BattleLog): number[] {
  return [log.matches[0].player.mr, ...log.matches.map(row => row.mrAfter)]
}

export function battleGaps(log: BattleLog): MrGap[] {
  return log.matches.flatMap((row, index) => row.gapBefore ? [{ match: index + 1, before: row.player.mr }] : [])
}

export function parseBattleFile(content: string, target: MrTarget): BattleLog {
  if (!isMrTarget(target) || new TextEncoder().encode(content).length > MR_BATTLE_FILE_MAX_BYTES) {
    throw new MrStorageError('invalid')
  }
  let log: BattleLog
  try { log = parseBattleLog(JSON.parse(content.trim())) }
  catch { throw new MrStorageError('invalid') }
  if (log.playerId !== target.playerId || log.character !== target.character) throw new MrStorageError('invalid')
  return log
}

/** Use shared matches as anchors. Only an observed sequence can close a gap. */
export function mergeBattleLogs(previous: BattleLog | undefined, incoming: BattleLog): BattleLog {
  const next = parseBattleLog(incoming)
  if (!previous) return next
  const saved = parseBattleLog(previous)
  if (saved.playerId !== next.playerId || saved.character !== next.character) throw new Error('対戦履歴の記録対象が異なります。')
  const old = saved.matches, fresh = next.matches
  if (fresh[0].playedAt > old.at(-1)!.playedAt) {
    // Even equal ratings cannot establish that the two games were consecutive.
    const matches = [...old, { ...fresh[0], gapBefore: true }, ...fresh.slice(1)]
    return parseBattleLog({ ...saved, schemaVersion: 2, matches })
  }

  const existing = new Map(old.map((row, i) => [key(row), i]))
  const matches: BattleMatch[] = []
  let oldStart = 0, freshStart = 0
  for (const [j, row] of fresh.entries()) {
    const i = existing.get(key(row))
    if (i === undefined) continue
    // Between anchors only one window can supply extra games, and only where
    // the other explicitly marked a gap. Two different sequences are ambiguous.
    const oldExtra = i > oldStart, freshExtra = j > freshStart
    if (i < oldStart || oldExtra && freshExtra ||
        oldStart > 0 && (oldExtra && !row.gapBefore || freshExtra && !old[i].gapBefore)) {
      throw new Error('重複範囲の試合内容または順序が一致しません。')
    }
    while (oldStart < i) matches.push(old[oldStart++])
    while (freshStart < j) matches.push(fresh[freshStart++])
    const gap = oldExtra ? old[i].gapBefore : freshExtra ? row.gapBefore : old[i].gapBefore && row.gapBefore
    matches.push(reconcile(old[i], row, gap))
    oldStart = i + 1
    freshStart = j + 1
  }
  if (!oldStart) throw new Error('前回と共通する試合がなく、日時からも前後関係を確認できません。')
  if (oldStart < old.length && freshStart < fresh.length) throw new Error('重複範囲の後の試合が一致しません。')
  const merged = matches.concat(old.slice(oldStart), fresh.slice(freshStart))
  return parseBattleLog({ ...saved, schemaVersion: merged.some(row => row.gapBefore) ? 2 : 1, matches: merged })
}
