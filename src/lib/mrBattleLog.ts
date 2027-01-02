import { isMrTarget, MR_BATTLE_FILE_MAX_BYTES, mrCharacters, MrStorageError, type MrTarget } from './mrHistoryFile.ts'

export type BattleFighter = {
  name: string
  character: string
  control: 'classic' | 'modern'
  rank: string
  platform: string
  mr: number
}

export type BattleMatch = {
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
  schemaVersion: 1
  source: string
  matches: BattleMatch[]
}

function exact(value: unknown, fields: string[]): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key))
}

function rating(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 9999
}

function fighter(value: unknown): value is BattleFighter {
  return exact(value, ['name', 'character', 'control', 'rank', 'platform', 'mr']) &&
    [value.name, value.character, value.rank, value.platform].every(field =>
      typeof field === 'string' && field.length <= 128 && field.trim() && !/[\x00-\x1f\x7f]/.test(field)) &&
    (value.control === 'classic' || value.control === 'modern') && rating(value.mr)
}

function validDate(utc: string) {
  return Number.isFinite(Date.parse(utc)) && new Date(utc).toISOString() === utc
}

function match(value: unknown, character: string): value is BattleMatch {
  if (!exact(value, ['playedAt', 'observedAt', 'mode', 'result', 'side', 'replayViews', 'player', 'opponent', 'mrAfter'])) return false
  const { playedAt, observedAt, mode, result, side, replayViews, player, opponent, mrAfter } = value
  return typeof playedAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d\d:\d\d\+09:00$/.test(playedAt) &&
    validDate(playedAt.slice(0, 16) + ':00.000Z') &&
    typeof observedAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d\.\d{3}Z$/.test(observedAt) &&
    validDate(observedAt) && Date.parse(playedAt) <= Date.parse(observedAt) &&
    mode === 'ranked' && (side === 'left' || side === 'right') &&
    typeof replayViews === 'number' && Number.isSafeInteger(replayViews) && replayViews >= 0 &&
    fighter(player) && player.character === character && fighter(opponent) && rating(mrAfter) &&
    (result === 'win' ? mrAfter > player.mr : result === 'loss' ? mrAfter < player.mr : result === 'draw' && mrAfter === player.mr)
}

// The list has minute precision and no replay ID. Do not use changing display names as IDs.
function key(row: BattleMatch) {
  return JSON.stringify([row.playedAt, row.player.mr, row.opponent.mr, row.opponent.character, row.side])
}

function sameFighter(a: BattleFighter, b: BattleFighter) {
  return a.character === b.character && a.control === b.control && a.mr === b.mr && a.rank === b.rank
}

function reconcile(a: BattleMatch, b: BattleMatch): BattleMatch {
  if (a.playedAt !== b.playedAt || a.side !== b.side || a.mrAfter !== b.mrAfter || a.result !== b.result ||
      !sameFighter(a.player, b.player) || !sameFighter(a.opponent, b.opponent)) {
    throw new Error('重複範囲の試合内容または順序が一致しません。')
  }
  // The latest observation supplies the display names, platform labels and view count.
  if (a.observedAt === b.observedAt) return a.replayViews >= b.replayViews ? a : b
  return a.observedAt > b.observedAt ? a : b
}

export function parseBattleLog(input: unknown): BattleLog {
  if (!exact(input, ['schemaVersion', 'playerId', 'character', 'source', 'matches'])) throw new Error('対戦履歴の形式が不正です。')
  const target = { playerId: input.playerId, character: input.character }
  if (!isMrTarget(target) || input.schemaVersion !== 1 ||
      input.source !== `https://www.streetfighter.com/6/buckler/ja-jp/profile/${target.playerId}/battlelog/rank` ||
      !Array.isArray(input.matches) || !input.matches.length) throw new Error('対戦履歴の対象・版・出典・件数を確認してください。')

  const matches: BattleMatch[] = []
  const seen = new Set<string>()
  for (const [index, row] of input.matches.entries()) {
    if (!match(row, mrCharacters[target.character])) throw new Error(`${index + 1}件目の対戦データが不正です。`)
    const last = matches.at(-1)
    const id = key(row)
    if (last && key(last) === id) {
      matches[matches.length - 1] = reconcile(last, row)
      continue
    }
    if (seen.has(id) || last && (row.playedAt < last.playedAt || row.player.mr !== last.mrAfter)) {
      throw new Error(`${index + 1}件目の重複・試合順・MRのつながりを確認してください。`)
    }
    seen.add(id)
    matches.push(row)
  }
  return { schemaVersion: 1, ...target, source: input.source, matches }
}

export function battleRatings(log: BattleLog): number[] {
  return [log.matches[0].player.mr, ...log.matches.map(row => row.mrAfter)]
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

/** Align the windows on a shared match, then check every overlapping position. */
export function mergeBattleLogs(previous: BattleLog | undefined, incoming: BattleLog): BattleLog {
  const next = parseBattleLog(incoming)
  if (!previous) return next
  const saved = parseBattleLog(previous)
  if (saved.playerId !== next.playerId || saved.character !== next.character) throw new Error('対戦履歴の記録対象が異なります。')
  const existing = new Map(saved.matches.map((row, i) => [key(row), i]))
  const anchor = next.matches.findIndex(row => existing.has(key(row)))
  if (anchor < 0) throw new Error('前回と共通する試合がありません。重なる範囲を含めてください。')
  const offset = existing.get(key(next.matches[anchor]))! - anchor
  const matches: BattleMatch[] = []
  for (let i = Math.min(0, offset); i < Math.max(saved.matches.length, offset + next.matches.length); i++) {
    const a = saved.matches[i], b = next.matches[i - offset]
    matches.push(a && b ? reconcile(a, b) : a ?? b)
  }
  return parseBattleLog({ ...saved, matches })
}
