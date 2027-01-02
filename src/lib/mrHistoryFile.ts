// Store the initial rating once, followed by one rating per match, in order.
// The original text doubles as the revision used for optimistic writes.
export const MR_FILE_MAX_BYTES = 1024 * 1024
export const MR_BATTLE_FILE_MAX_BYTES = 64 * 1024 * 1024

// No target denotes only the original, unassigned Ken record.
export const mrCharacters = { ryu: 'リュウ', ken: 'ケン' } as const
export type MrTarget = { playerId: string; character: keyof typeof mrCharacters }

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

export function parseMrFile(content: string, target?: MrTarget): number[] {
  if (new TextEncoder().encode(content).length > MR_FILE_MAX_BYTES) throw new MrStorageError('invalid')
  let data
  try {
    data = JSON.parse(content.trim())
  } catch {
    throw new MrStorageError('invalid')
  }
  const matches = target === undefined
    ? data?.schemaVersion === 1 && data.character === 'ken' && Object.keys(data).length === 3
    : isMrTarget(target) && data?.schemaVersion === 2 && data.playerId === target.playerId &&
      data.character === target.character && Object.keys(data).length === 4
  if (!matches ||
      !Array.isArray(data.values) || data.values.length < 2 ||
      !data.values.every((v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 9999)) {
    throw new MrStorageError('invalid')
  }
  return data.values
}

export function formatMrFile(values: readonly number[], target?: MrTarget): string {
  const record = target === undefined ? { schemaVersion: 1, character: 'ken', values }
    : { schemaVersion: 2, playerId: target.playerId, character: target.character, values }
  const content = JSON.stringify(record, null, 2) + '\n'
  parseMrFile(content, target)
  return content
}
