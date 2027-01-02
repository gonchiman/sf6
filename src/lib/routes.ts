import { ALL_PAGES, type NavigationPage } from './navigation.ts'
import { STEAM_PLAYER_COUNT_GAMES } from './steamPlayerCountGames.ts'
import type { SteamPlayerCountGame } from '../types/steamPlayerCount.ts'

type SimplePage = Exclude<NavigationPage, 'characters' | 'steam-player-count'>
export type AppRoute =
  | { [Page in SimplePage]: { page: Page } }[SimplePage]
  | { page: 'steam-player-count'; trendGame?: SteamPlayerCountGame }
  | { page: 'characters'; characterId: string | null }
  | { page: 'balance-adjustment-detail'; adjustmentId: string; scope: string | null }

export function characterHash(characterId: string): string {
  return `#characters/${encodeURIComponent(characterId)}`
}

export function steamTrendHash(game: SteamPlayerCountGame): string {
  return `#steam-player-count/${game.key}`
}

export function balanceAdjustmentDetailHash(adjustmentId: string, scope: string | null = null): string {
  const base = `#balance-adjustments/${encodeURIComponent(adjustmentId)}`
  return scope ? `${base}?scope=${encodeURIComponent(scope)}` : base
}

export function parseHashRoute(hash: string): AppRoute {
  const page = ALL_PAGES.find(item => hash === item.href || hash === item.href + '/')?.id
  if (page === 'characters') return { page, characterId: null }
  if (page) return { page }

  const trendGame = STEAM_PLAYER_COUNT_GAMES.find(game => hash === steamTrendHash(game))
  if (trendGame) return { page: 'steam-player-count', trendGame }

  const adjustmentDetail = /^#balance-adjustments\/([^/?#]+)(?:\?([^#]*))?$/.exec(hash)
  if (adjustmentDetail) {
    const encodedId = adjustmentDetail[1]
    let adjustmentId: string
    try {
      adjustmentId = decodeURIComponent(encodedId)
    } catch {
      adjustmentId = encodedId
    }
    const scope = new URLSearchParams(adjustmentDetail[2]).get('scope') || null
    return { page: 'balance-adjustment-detail', adjustmentId, scope }
  }
  if (hash.startsWith('#characters/')) {
    const encodedId = hash.slice('#characters/'.length)
    try {
      return { page: 'characters', characterId: decodeURIComponent(encodedId) }
    } catch {
      return { page: 'characters', characterId: encodedId }
    }
  }
  return { page: 'home' }
}
