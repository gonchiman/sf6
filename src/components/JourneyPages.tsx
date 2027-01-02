import { ARCHIVE, ARCHIVE_NAV_GROUPS, HOME, TOOLS } from '../lib/navigation'
import { ElementLocationCopyButton } from './ElementLocationCopyButton'
import { SteamHome } from './SteamHome'
import './JourneyPages.css'

const TOOLS_TITLE = 'ツール一覧'

export function HomePage() {
  return <div className="home-layout">
    <HomeTools />
    <SteamHome />
  </div>
}

function HomeTools() {
  return <nav className="home-tools" aria-labelledby="home-tools-title">
    <div className="directory-heading">
      <h2 id="home-tools-title">{TOOLS_TITLE}</h2>
      <ElementLocationCopyButton segments={[HOME.title, TOOLS_TITLE]} />
    </div>
    <ul>
      {TOOLS.map(tool => <li key={tool.id}>
        <a href={tool.href}>{tool.label}</a>
      </li>)}
    </ul>
    <div className="home-archive">
      <a href={ARCHIVE.href}>{ARCHIVE.label}</a>
    </div>
  </nav>
}

export function ToolPage() {
  return <p className="journey-pending">準備中</p>
}

function LinkArrow() {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 12h16m-6-6 6 6-6 6" />
  </svg>
}

export function ArchivePage() {
  return <nav className="archive-directory" aria-label="保管庫のページ一覧">
    {ARCHIVE_NAV_GROUPS.map(group => <section key={group.label}>
      <div className="directory-heading">
        <h2>{group.label}</h2>
        <ElementLocationCopyButton segments={[HOME.label, ARCHIVE.label, group.label]} />
      </div>
      <ul>
        {group.items.map(item => <li key={item.id}>
          <a href={item.href}>{item.label}<LinkArrow /></a>
        </li>)}
      </ul>
    </section>)}
  </nav>
}
