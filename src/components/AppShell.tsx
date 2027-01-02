import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { APP_TITLE, ARCHIVE, HOME, menuPage, type NavigationPage } from '../lib/navigation'
import { AppSidebar } from './AppSidebar'
import { ElementLocationCopyButton } from './ElementLocationCopyButton'
import '../navigation.css'

const SIDEBAR_DRAWER_QUERY = '(max-width: 1140px)'

type AppShellProps = {
  activePage: NavigationPage
  title: string
  children: ReactNode
}

export function AppShell({ activePage, title, children }: AppShellProps) {
  const selected = menuPage(activePage)
  const archived = selected === 'archive' && activePage !== 'archive'
  const parents = archived ? [HOME, ARCHIVE] : [HOME]
  const archiveScroll = useRef(0)

  // The list/detail pages manage their own scroll within the same activePage.
  useLayoutEffect(() => {
    if (activePage === ARCHIVE.id) {
      window.scrollTo({ top: archiveScroll.current, behavior: 'instant' })
      const remember = () => { archiveScroll.current = window.scrollY }
      window.addEventListener('scroll', remember)
      return () => window.removeEventListener('scroll', remember)
    }
    if (!archived) archiveScroll.current = 0
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [activePage, archived])

  useEffect(() => {
    document.title = `${title} | ${APP_TITLE} – STREET FIGHTER 6`
  }, [title])

  const [sidebarOpen, setSidebarOpen] = useState(false)
  const sidebarToggleRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!sidebarOpen) return

    const drawerMedia = window.matchMedia(SIDEBAR_DRAWER_QUERY)
    if (!drawerMedia.matches) {
      setSidebarOpen(false)
      return
    }

    const previousOverflow = document.body.style.overflow
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopImmediatePropagation()
      setSidebarOpen(false)
      window.requestAnimationFrame(() => sidebarToggleRef.current?.focus())
    }
    const handleDesktopChange = (event: MediaQueryListEvent) => {
      if (event.matches) return
      setSidebarOpen(false)
      window.requestAnimationFrame(() => {
        document.querySelector<HTMLAnchorElement>('.sidebar-nav-link.active')?.focus()
      })
    }

    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown, { capture: true })
    drawerMedia.addEventListener('change', handleDesktopChange)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown, { capture: true })
      drawerMedia.removeEventListener('change', handleDesktopChange)
    }
  }, [sidebarOpen])

  const closeSidebar = () => {
    if (!sidebarOpen) return
    setSidebarOpen(false)
    if (window.matchMedia(SIDEBAR_DRAWER_QUERY).matches) {
      window.requestAnimationFrame(() => sidebarToggleRef.current?.focus())
    }
  }

  return (
    <div className="app-shell">
      <AppSidebar activePage={selected} open={sidebarOpen} onClose={closeSidebar} />

      <div className="app-main" inert={sidebarOpen ? true : undefined}>
        <header className="mobile-topbar">
          <button
            ref={sidebarToggleRef}
            className="sidebar-toggle"
            type="button"
            aria-controls="app-sidebar"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(true)}
          >
            <span className="sidebar-toggle-icon" aria-hidden="true"><i /><i /><i /></span>
            <span>メニュー</span>
          </button>
          <span className="mobile-page-title">{APP_TITLE}</span>
          <a className="mobile-brand-mark" href={HOME.href} aria-label={`${APP_TITLE} ホーム`}>6</a>
        </header>

        <main className={archived ? 'app-content' : 'app-content journey-content'} id={activePage}>
          <header className="page-header">
            <h1>{title}</h1>
            {activePage === 'home' && <ElementLocationCopyButton segments={[title]} />}
          </header>
          {activePage !== 'home' && <div className="page-path">
            <nav aria-label="パンくず">
              <ol>
                {parents.map(parent => <li key={parent.id}>
                  <a href={parent.href}>{parent.label}</a>
                  <span aria-hidden="true">›</span>
                </li>)}
                <li aria-current="page">{title}</li>
              </ol>
            </nav>
            <ElementLocationCopyButton segments={[...parents.map(parent => parent.label), title]} />
          </div>}
          {children}
        </main>
      </div>
    </div>
  )
}
