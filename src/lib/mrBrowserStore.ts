import { parseBattleFile } from './mrBattleLog.ts'
import {
  asStorageError, MR_BATTLE_FILE_MAX_BYTES, MR_FILE_MAX_BYTES, mrBattleFilename, mrFilename, MrStorageError,
  parseMrFile, type MrStore, type MrTarget,
} from './mrHistoryFile.ts'

const rootName = 'OD LAB'
const folderName = 'MR推移'
const databaseName = 'od-lab-mr'
const permission = { mode: 'readwrite' } as const

type Directory = FileSystemDirectoryHandle & {
  queryPermission(options: typeof permission): Promise<PermissionState>
  requestPermission(options: typeof permission): Promise<PermissionState>
}
type Picker = (options: { id: string; startIn: 'documents'; mode: 'readwrite' }) => Promise<Directory>
type Registration = { root: Directory; label: string }

function picker() {
  if (typeof window === 'undefined') return
  const select = (window as Window & { showDirectoryPicker?: Picker }).showDirectoryPicker
  try {
    if (typeof select === 'function' && window.indexedDB) return select.bind(window)
  } catch {
    // Site storage can be disabled even when the picker is present.
  }
}

export function browserFolderSupported(): boolean {
  return !!picker()
}

// Keep just the dedicated folder and display name in IndexedDB, never its parent or MR data.
async function registration(next?: Registration): Promise<Registration | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('settings')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise<Registration | undefined>((resolve, reject) => {
      const transaction = db.transaction('settings', next ? 'readwrite' : 'readonly')
      const store = transaction.objectStore('settings')
      const request = next ? store.put(next, 'directory') : store.get('directory')
      transaction.oncomplete = () => resolve(next ?? request.result)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    db.close()
  }
}

function storageError(error: unknown) {
  if (error instanceof DOMException && error.name === 'NotAllowedError') return new MrStorageError('permission')
  return asStorageError(error)
}

export async function restoreMrFolder(target?: MrTarget): Promise<MrStore | null> {
  if (!browserFolderSupported()) return null
  try {
    const saved = await registration()
    return saved ? new BrowserMrStore(saved, target) : null
  } catch (error) {
    throw asStorageError(error)
  }
}

export async function chooseMrFolder(target?: MrTarget): Promise<MrStore | null> {
  const select = picker()
  if (!select) throw new MrStorageError('unavailable')
  let picked: Directory
  try {
    picked = await select({ id: 'od-lab-mr', startIn: 'documents', ...permission })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null
    throw storageError(error)
  }
  try {
    const root = picked.name.toUpperCase() === rootName
      ? picked : await picked.getDirectoryHandle(rootName, { create: true }) as Directory
    const label = root === picked ? root.name : `${picked.name} / ${root.name}`
    const saved = { root, label }
    await registration(saved)
    return new BrowserMrStore(saved, target)
  } catch (error) {
    throw storageError(error)
  }
}

// Only a user gesture may request permission, including after a page reload.
export async function authorizeMrFolder(store: MrStore): Promise<void> {
  if (!(store instanceof BrowserMrStore)) throw new MrStorageError('unavailable')
  try {
    if (await store.root.requestPermission(permission) !== 'granted') throw new MrStorageError('permission')
  } catch (error) {
    throw storageError(error)
  }
}

async function existingFile(root: Directory, filename: string): Promise<FileSystemFileHandle | null> {
  if (await root.queryPermission(permission) !== 'granted') throw new MrStorageError('permission')
  try {
    const folder = await root.getDirectoryHandle(folderName)
    return await folder.getFileHandle(filename)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return null
    throw error
  }
}

async function rawFile(handle: FileSystemFileHandle, limit = MR_FILE_MAX_BYTES): Promise<string> {
  const file = await handle.getFile()
  if (file.size > limit) throw new MrStorageError('invalid')
  const bytes = await file.arrayBuffer()
  try {
    // Preserve the BOM as part of the revision, including files written by external tools.
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    throw new MrStorageError('invalid')
  }
}

// A new file exists as an empty entry even if createWritable or close fails.
async function removeEmptyPlaceholder(folder: FileSystemDirectoryHandle, file: FileSystemFileHandle, filename: string) {
  const current = await folder.getFileHandle(filename)
  if ((current === file || await file.isSameEntry(current)) && (await current.getFile()).size === 0) {
    await folder.removeEntry(filename)
  }
}

async function withFileLock<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await (navigator.locks ? navigator.locks.request(databaseName, operation) : operation())
  } catch (error) {
    throw storageError(error)
  }
}

class BrowserMrStore implements MrStore {
  readonly root: Directory
  readonly label: string
  readonly readBattles?: MrStore['readBattles']
  private readonly target?: MrTarget
  private readonly filename: string

  constructor({ root, label }: Registration, target?: MrTarget) {
    this.root = root
    this.target = target
    this.filename = mrFilename(target)
    this.label = `${label} / ${folderName} / ${this.filename}`
    if (target) {
      const filename = mrBattleFilename(target)
      this.readBattles = () => withFileLock(async () => {
        const handle = await existingFile(root, filename)
        if (!handle) return null
        const content = await rawFile(handle, MR_BATTLE_FILE_MAX_BYTES)
        parseBattleFile(content, target)
        return content
      })
    }
  }

  private async current() {
    const handle = await existingFile(this.root, this.filename)
    if (!handle) return null
    const content = await rawFile(handle)
    parseMrFile(content, this.target)
    return content
  }

  read() {
    return withFileLock(() => this.current())
  }

  async save(expected: string | null, content: string) {
    parseMrFile(content, this.target)
    await withFileLock(async () => {
      if (await this.current() !== expected) throw new MrStorageError('conflict')
      const options = { create: expected === null }
      const folder = await this.root.getDirectoryHandle(folderName, options)
      const file = await folder.getFileHandle(this.filename, options)
      let writer: FileSystemWritableFileStream | undefined
      try {
        writer = await file.createWritable()
        await writer.write(content)
        // Changes are staged until close(). Recheck edits from outside this browser too.
        if (await rawFile(file) !== (expected ?? '')) throw new MrStorageError('conflict')
        await writer.close()
      } catch (error) {
        await writer?.abort().catch(() => {})
        if (expected === null) await removeEmptyPlaceholder(folder, file, this.filename).catch(() => {})
        throw error
      }
    })
  }
}
