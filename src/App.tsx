import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { AppShell } from './components/AppShell'
import { ArchivePage, HomePage, ToolPage } from './components/JourneyPages'
import { MrProgressPage } from './components/MrProgressPage'
import { ALL_PAGES } from './lib/navigation'
import { parseHashRoute, type AppRoute } from './lib/routes'
import './App.css'

const ArchivedPage = lazy(() => import('./components/ArchivedPage'))

function pageContent(route: AppRoute, updateRoute: () => void) {
  switch (route.page) {
    case 'home': return <HomePage />
    case 'archive': return <ArchivePage />
    case 'mr-progress': return <MrProgressPage />
    case 'skill-progress':
    case 'hadoken-lab':
      return <ToolPage />
    default:
      return <Suspense fallback={<p role="status">読み込み中…</p>}>
        <ArchivedPage route={route} onRouteChange={updateRoute} />
      </Suspense>
  }
}

export default function App() {
  const [route, setRoute] = useState(() => parseHashRoute(window.location.hash))
  const updateRoute = useCallback(() => setRoute(parseHashRoute(window.location.hash)), [])

  useEffect(() => {
    window.addEventListener('hashchange', updateRoute)
    return () => window.removeEventListener('hashchange', updateRoute)
  }, [updateRoute])

  const activePage = route.page === 'balance-adjustment-detail' ? 'balance-adjustments' : route.page
  const title = route.page === 'balance-adjustment-detail'
    ? 'バトル変更詳細'
    : ALL_PAGES.find(item => item.id === activePage)!.title
  return <AppShell activePage={activePage} title={title}>
    {pageContent(route, updateRoute)}
  </AppShell>
}
