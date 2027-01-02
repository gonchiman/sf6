import { useEffect, useState } from 'react'
import { startPublishedDataRefresh } from './publishedDataRefresh.ts'
import { createSteamHomeController, initialSteamHome } from './steamHome.ts'

export function useSteamHome() {
  const [state, setState] = useState(initialSteamHome)
  useEffect(() => {
    const controller = createSteamHomeController(setState)
    const refresh = () => { void controller.refresh() }
    refresh()
    const stop = startPublishedDataRefresh(refresh)
    return () => { stop(); controller.dispose() }
  }, [])
  return state
}
