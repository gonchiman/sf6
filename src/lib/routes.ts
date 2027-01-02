import { ALL_PAGES, type NavigationPage } from './navigation.ts'

type SimplePage = Exclude<NavigationPage, 'characters'>
export type AppRoute =
  | { [Page in SimplePage]: { page: Page } }[SimplePage]
  | { page: 'characters'; characterId: string | null }
  | { page: 'balance-adjustment-detail'; adjustmentId: string; scope: string | null }

export function characterHash(characterId: string): string {
  return `#characters/${encodeURIComponent(characterId)}`
}

export function balanceAdjustmentDetailHash(adjustmentId: string, scope: string | null = null): string {
  const base = `#balance-adjustments/${encodeURIComponent(adjustmentId)}`
  return scope ? `${base}?scope=${encodeURIComponent(scope)}` : base
}

export function parseHashRoute(hash: string): AppRoute {
  const page = ALL_PAGES.find(item => hash === item.href || hash === item.href + '/')?.id
  if (page === 'characters') return { page, characterId: null }
  if (page) return { page }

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
