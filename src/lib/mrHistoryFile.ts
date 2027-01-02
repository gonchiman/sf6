// Store the initial rating once, followed by one rating per match, in order.
// The original text doubles as the revision used for optimistic writes.
export const MR_FILE_MAX_BYTES = 1024 * 1024
export const MR_BATTLE_FILE_MAX_BYTES = 64 * 1024 * 1024

// No target denotes only the original, unassigned Ken record.
export const mrCharacters = { ryu: 'リュウ', ken: 'ケン' } as const
export type MrTarget = { playerId: string; character: keyof typeof mrCharacters }
// The first recorded match after a break has its own opening rating.
// match is a one-based record number, never an estimate of matches played.
export type MrGap = { match: number; before: number }
export type MrRecord = { values: number[]; gaps: MrGap[] }

export function isMrTarget(value: unknown): value is MrTarget {
  return typeof value === 'object' && value !== null && Object.keys(value).length === 2 &&
    'playerId' in value && typeof value.playerId === 'string' && /^\d{10}$/.test(value.playerId) &&
    'character' in value && typeof value.character === 'string' && Object.hasOwn(mrCharacters, value.character)
}

export function mrFilename(target?: MrTarget): string {
  if (target === undefined) return 'ken.json'
  if (!isMrTarget(target)) throw new MrStorageError('invalid')
  return `${target.playerId}-${target.character}.json`
}

export function mrBattleFilename(target: MrTarget): string {
  if (!isMrTarget(target)) throw new MrStorageError('invalid')
  return `${target.playerId}-${target.character}.matches.json`
}

export type MrStore = {
  label: string
  read: () => Promise<string | null>
  readBattles?: () => Promise<string | null>
  save: (expected: string | null, content: string) => Promise<void>
}

const storageMessages = {
  conflict: '別の操作で記録が変更されました。再読み込みして内容を確認してください。',
  invalid: 'MR記録の対象・形式・容量を確認してください。上書きはしていません。',
  permission: '保存先へのアクセスを許可してください。',
  storage: '保存先にアクセスできません。フォルダを確認して再試行してください。',
  unavailable: 'このブラウザではフォルダを登録できません。',
} as const

export class MrStorageError extends Error {
  readonly code: keyof typeof storageMessages
  constructor(code: keyof typeof storageMessages) {
    super(storageMessages[code])
    this.code = code
  }
}

export function asStorageError(error: unknown): MrStorageError {
  return error instanceof MrStorageError ? error : new MrStorageError('storage')
}

export function isMrRating(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 9999
}

export function parseMrFile(content: string, target?: MrTarget): MrRecord {
  if (new TextEncoder().encode(content).length > MR_FILE_MAX_BYTES) throw new MrStorageError('invalid')
  let data
  try {
    data = JSON.parse(content.trim())
  } catch {
    throw new MrStorageError('invalid')
  }
  const segmented = data?.schemaVersion === 3
  const matches = target === undefined
    ? (data?.schemaVersion === 1 || segmented) && data.character === 'ken' && Object.keys(data).length === (segmented ? 4 : 3)
    : isMrTarget(target) && (data?.schemaVersion === 2 || segmented) && data.playerId === target.playerId &&
      data.character === target.character && Object.keys(data).length === (segmented ? 5 : 4)
  if (!matches || !Array.isArray(data.values) || data.values.length < 2 || !data.values.every(isMrRating)) {
    throw new MrStorageError('invalid')
  }
  const gaps = segmented ? data.gaps : []
  if (!Array.isArray(gaps) || (segmented && !gaps.length)) throw new MrStorageError('invalid')
  let previous = 1
  for (const gap of gaps) {
    if (!Number.isInteger(gap?.match) || gap.match <= previous || gap.match >= data.values.length ||
      !isMrRating(gap.before) || Object.keys(gap).length !== 2) throw new MrStorageError('invalid')
    previous = gap.match
  }
  return { values: data.values, gaps }
}

export function formatMrFile(values: readonly number[], target?: MrTarget, gaps: readonly MrGap[] = []): string {
  const record = {
    schemaVersion: gaps.length ? 3 : target ? 2 : 1,
    playerId: target?.playerId, character: target?.character ?? 'ken', values,
    ...(gaps.length > 0 && { gaps }),
  }
  const content = JSON.stringify(record, null, 2) + '\n'
  parseMrFile(content, target)
  return content
}
