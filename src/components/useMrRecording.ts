import { useCallback, useEffect, useState } from 'react'
import { authorizeMrFolder, browserFolderSupported, chooseMrFolder, restoreMrFolder } from '../lib/mrBrowserStore'
import { asStorageError, formatMrFile, MrStorageError, parseMrFile, type MrStore } from '../lib/mrHistoryFile'
import { isMrLocalHost, localMrStore } from '../lib/mrLocalStore'
import { sampleMrHistory, type MrHistory } from '../lib/mrProgress'

type Recording = {
  store?: MrStore
  // An absent snapshot must never be treated as a missing (new) file.
  snapshot?: { content: string | null; history?: MrHistory }
  error?: MrStorageError
}

export function useMrRecording(show: (history: MrHistory) => void) {
  const [recording, setRecording] = useState<Recording>({})
  const [busy, setBusy] = useState(true)
  const local = typeof window !== 'undefined' && isMrLocalHost(window.location.hostname)
  const folders = !local && typeof window !== 'undefined' && browserFolderSupported()
  const { store, snapshot, error } = recording

  const load = useCallback(async (operation: 'restore' | 'choose' | 'authorize' | 'reload',
    current?: MrStore, signal?: AbortSignal) => {
    setBusy(true)
    let target = current
    try {
      if (operation === 'choose') {
        const chosen = await chooseMrFolder()
        if (!chosen) return
        target = chosen
      } else if (operation === 'authorize' && target) {
        await authorizeMrFolder(target)
      } else if (!target) {
        if (local) target = localMrStore(import.meta.env.BASE_URL)
        else if (folders) target = await restoreMrFolder() ?? undefined
      }
      if (!target || signal?.aborted) return
      const content = await target.read()
      if (signal?.aborted) return
      const history = content === null ? undefined : { values: parseMrFile(content), isSample: false }
      setRecording({ store: target, snapshot: { content, history } })
      // Registering an empty folder after a temporary preview should keep the user's input.
      if (history || operation !== 'choose' || current) show(history ?? sampleMrHistory)
    } catch (cause) {
      if (!signal?.aborted) setRecording({ store: target, error: asStorageError(cause) })
    } finally {
      if (!signal?.aborted) setBusy(false)
    }
  }, [local, folders, show])

  useEffect(() => {
    const controller = new AbortController()
    void load('restore', undefined, controller.signal)
    return () => controller.abort()
  }, [load])

  async function save(values: readonly number[]) {
    if (!store || !snapshot || busy) throw new MrStorageError('storage')
    const content = formatMrFile(values)
    setBusy(true)
    try {
      await store.save(snapshot.content, content)
      const history = { values, isSample: false }
      setRecording({ store, snapshot: { content, history } })
      show(history)
    } catch (cause) {
      const problem = asStorageError(cause)
      setRecording({ ...recording, error: problem })
      throw problem
    } finally {
      setBusy(false)
    }
  }

  return {
    busy, error, folders, store, saved: snapshot?.history, manual: !local && !folders,
    save: snapshot ? save : undefined,
    choose: () => load('choose', store),
    refresh: () => load(error?.code === 'permission' && !local ? 'authorize' : 'reload', store),
  }
}
