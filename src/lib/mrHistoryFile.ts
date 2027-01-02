// Store the initial rating once, followed by one rating per match, in order.
// The original text doubles as the revision used for optimistic writes.
export const MR_FILE_MAX_BYTES = 1024 * 1024

export type MrStore = {
  label: string
  read: () => Promise<string | null>
  save: (expected: string | null, content: string) => Promise<void>
}

const storageMessages = {
  conflict: '別の操作で記録が変更されました。再読み込みして内容を確認してください。',
  invalid: 'ken.json の形式または容量を確認してください。上書きはしていません。',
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

export function parseMrFile(content: string): number[] {
  if (new TextEncoder().encode(content).length > MR_FILE_MAX_BYTES) throw new MrStorageError('invalid')
  let data
  try {
    data = JSON.parse(content.trim())
  } catch {
    throw new MrStorageError('invalid')
  }
  if (data?.schemaVersion !== 1 || data.character !== 'ken' || Object.keys(data).length !== 3 ||
      !Array.isArray(data.values) || data.values.length < 2 ||
      !data.values.every((v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 9999)) {
    throw new MrStorageError('invalid')
  }
  return data.values
}

export function formatMrFile(values: readonly number[]): string {
  const content = JSON.stringify({ schemaVersion: 1, character: 'ken', values }, null, 2) + '\n'
  parseMrFile(content)
  return content
}
