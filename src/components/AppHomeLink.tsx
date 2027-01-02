import { APP_TITLE, HOME, type MenuPage } from '../lib/navigation'

type AppHomeLinkProps = {
  activePage: MenuPage
  onClick?: () => void
}

export function AppHomeLink({ activePage, onClick }: AppHomeLinkProps) {
  return (
    <a className="app-home-link" href={HOME.href} onClick={onClick}
      aria-label={`${APP_TITLE} ${HOME.label}`}
      aria-current={activePage === HOME.id ? 'page' : undefined}>
      <img src={`${import.meta.env.BASE_URL}over-drive-lab.svg`} width="50" height="28" alt={APP_TITLE} />
    </a>
  )
}
