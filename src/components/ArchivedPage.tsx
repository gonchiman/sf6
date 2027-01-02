import { lazy, type ComponentType } from 'react'
import { characterHash, type AppRoute } from '../lib/routes'
import type { MenuPage } from '../lib/navigation'
import '../win-rates.css'
import '../table.css'

type ArchivedRoute = Exclude<AppRoute, { page: MenuPage }>

function page<T extends ComponentType>(load: () => Promise<T>) {
  return lazy(async () => ({ default: await load() }))
}

const pages = {
  'win-rates': page(async () => (await import('./WinRatesPage')).WinRatesPage),
  'usage-rates': page(async () => (await import('./UsageRatesPage')).UsageRatesPage),
  'character-releases': page(async () => (await import('./CharacterReleasesPage')).CharacterReleasesPage),
  'character-traits': page(async () => (await import('./CharacterTraitsPage')).CharacterTraitsPage),
  'win-rate-history': page(async () => (await import('./WinRateHistoryPage')).WinRateHistoryPage),
  'monthly-win-rate-statistics': page(async () => (await import('./MonthlyWinRateStatisticsPage')).MonthlyWinRateStatisticsPage),
  'monthly-usage-rate-statistics': page(async () => (await import('./MonthlyUsageRateStatisticsPage')).MonthlyUsageRateStatisticsPage),
  'win-usage-correlation': page(async () => (await import('./WinUsageCorrelationPage')).WinUsageCorrelationPage),
  'expected-matches': page(async () => (await import('./ExpectedMatchesPage')).ExpectedMatchesPage),
  'control-type-ratio': page(async () => (await import('./ControlTypeRatioPage')).ControlTypeRatioPage),
  'rank-distribution': page(async () => (await import('./RankDistributionPage')).RankDistributionPage),
  'legend-analysis': page(async () => (await import('./LegendAnalysisPage')).LegendAnalysisPage),
  'legend-analysis-2': page(async () => (await import('./LegendPlayersPage')).LegendPlayersPage),
  'new-account-observation': page(async () => (await import('./NewAccountObservationPage')).NewAccountObservationPage),
  'parallel-fetch-test': page(async () => (await import('./ParallelFetchTestPage')).ParallelFetchTestPage),
  'fetch-interval-test': page(async () => (await import('./FetchIntervalTestPage')).FetchIntervalTestPage),
  'sample-survey': page(async () => (await import('./SampleSurveyPage')).SampleSurveyPage),
  'adjustment-analysis': page(async () => (await import('./BalanceAdjustmentAnalysisPage')).BalanceAdjustmentAnalysisPage),
}

const CharactersPage = lazy(async () => ({ default: (await import('./CharactersPage')).CharactersPage }))
const SteamPlayerCountPage = lazy(async () => ({ default: (await import('./SteamPlayerCountPage')).SteamPlayerCountPage }))
const BalanceAdjustmentPages = lazy(async () => ({
  default: (await import('./BalanceAdjustmentPages')).BalanceAdjustmentPages,
}))

export default function ArchivedPage({ route, onRouteChange }: {
  route: ArchivedRoute
  onRouteChange: () => void
}) {
  switch (route.page) {
    case 'steam-player-count':
      return <SteamPlayerCountPage key={route.trendGame?.key ?? 'default'}
        initialAppIds={route.trendGame && [route.trendGame.appId]} initialTab={route.trendGame ? 'trend' : 'hourly'} />
    case 'characters':
      return <CharactersPage characterId={route.characterId}
        onCharacterChange={id => { window.location.hash = characterHash(id) }} />
    case 'balance-adjustments':
    case 'balance-adjustment-detail':
      return <BalanceAdjustmentPages route={route} onRouteChange={onRouteChange} />
    default: {
      const Page = pages[route.page]
      return <Page />
    }
  }
}
