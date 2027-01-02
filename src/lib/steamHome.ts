import type { SteamPlayerCountAppId, SteamPlayerCountGame, SteamPlayerCountObservation } from '../types/steamPlayerCount.ts'
import { filterSteamPlayerCountObservations, getSteamPlayerCountJstDate, resolveSteamPlayerCountRange,
  resolveSteamPlayerCountTimeWindow } from './steamPlayerCount.ts'
import { sharedSteamPlayerCountFeed } from './steamPlayerCountComparisonFeed.ts'
import { createSteamPlayerCountController, initialSteamPlayerCountState, type SteamPlayerCountFeed,
  type SteamPlayerCountState } from './steamPlayerCountFeed.ts'
import { DEFAULT_STEAM_PLAYER_COUNT_GAME } from './steamPlayerCountGames.ts'

export interface SteamHomeGame {
  game: SteamPlayerCountGame
  latest: SteamPlayerCountObservation | null
  observations: readonly SteamPlayerCountObservation[]
  status: SteamPlayerCountState['status']
  refreshError: boolean
  bundled: boolean
}

function snapshot(state: SteamPlayerCountState) {
  const { now } = state
  const range = resolveSteamPlayerCountRange('24h', null, now)
  const window = resolveSteamPlayerCountTimeWindow('24h', now)!
  const item: SteamHomeGame = {
    game: DEFAULT_STEAM_PLAYER_COUNT_GAME,
    // The card reports the latest actual reading, even when the chart window is empty.
    latest: state.observations.filter(item => item.observedAt <= window.to).at(-1) ?? null,
    observations: filterSteamPlayerCountObservations(state.observations, range, 'all', window),
    status: state.status,
    refreshError: state.refreshError,
    bundled: state.publication?.source === 'bundled',
  }
  return { now, item }
}

export function initialSteamHome(now = new Date()) {
  return snapshot(initialSteamPlayerCountState('24h', now))
}

/** Include the last known JST date during an extended outage without moving the chart window. */
function homeFeed(feed: SteamPlayerCountFeed, clock: () => Date): SteamPlayerCountFeed {
  return {
    loadPublication: feed.loadPublication,
    loadRange(publication, range) {
      const now = clock().toISOString()
      const latest = publication.manifest.days
        .map(day => day.lastObservedAt <= now ? day.lastObservedAt : day.firstObservedAt)
        .filter(time => time <= now).sort().at(-1)
      const from = latest && getSteamPlayerCountJstDate(latest)
      return feed.loadRange(publication, from && from < range.from ? { from, to: range.to } : range)
    },
  }
}

export function createSteamHomeController(onChange: (state: ReturnType<typeof snapshot>) => void,
  clock = () => new Date(), createFeed: (id: SteamPlayerCountAppId) => SteamPlayerCountFeed = sharedSteamPlayerCountFeed) {
  const feed = createFeed(DEFAULT_STEAM_PLAYER_COUNT_GAME.appId)
  let verified: SteamPlayerCountState | undefined
  const { refresh, dispose } = createSteamPlayerCountController(homeFeed(feed, clock), state => {
    // Keep a verified reading across a JST date change while the new range loads.
    if (state.status === 'ready') verified = state
    else if (verified) {
      if (state.status === 'loading') return
      onChange(snapshot({ ...verified, now: state.now, refreshError: true }))
      return
    }
    onChange(snapshot(state))
  }, '24h', clock)
  return { refresh, dispose }
}
