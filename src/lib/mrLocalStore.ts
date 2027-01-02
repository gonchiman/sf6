import { mrFilename, MrStorageError, type MrStore, type MrTarget } from './mrHistoryFile.ts'

export function isMrLocalHost(hostname: string) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
}

/** Only loopback dev/preview servers have the Documents adapter. */
export function localMrStore(base: string, target?: MrTarget): MrStore {
  async function request(body: { action: 'read' | 'readBattles' } | { action: 'save'; expected: string | null; content: string }) {
    const response = await fetch(base + '__mr-history', {
      method: 'POST', cache: 'no-store', mode: 'same-origin', credentials: 'omit', redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-OD-Lab-MR': '1' },
      body: JSON.stringify({ ...body, target }), signal: AbortSignal.timeout(15_000),
    })
    if (response.status === 409) throw new MrStorageError('conflict')
    if (response.status === 422) throw new MrStorageError('invalid')
    if (!response.ok) throw new MrStorageError('storage')
    const data = await response.json()
    if (data?.content !== null && typeof data?.content !== 'string') throw new MrStorageError('storage')
    return data.content as string | null
  }
  return {
    label: `ドキュメント / OD LAB / MR推移 / ${mrFilename(target)}`,
    read: () => request({ action: 'read' }),
    readBattles: target ? () => request({ action: 'readBattles' }) : undefined,
    async save(expected, content) {
      const saved = await request({ action: 'save', expected, content })
      if (saved !== content) throw new MrStorageError('storage')
    },
  }
}
