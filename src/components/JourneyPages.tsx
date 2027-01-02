import { ARCHIVE, ARCHIVE_ITEMS, ARCHIVE_NAV_GROUPS, HOME, TOPICS, type Topic } from '../lib/navigation'
import { ElementLocationCopyButton } from './ElementLocationCopyButton'
import { JourneyIcon, LinkArrow } from './JourneyIcon'
import './JourneyPages.css'

export function HomePage() {
  return <>
    <div className="journey-cover">
      <p className="journey-fighter">リュウ</p>
      <p className="journey-goal">波動昇龍で<br />グランドマスターへ</p>
    </div>
    <nav className="journey-topics" aria-label="研究テーマ">
      {TOPICS.map(item => <a key={item.id} href={item.href}>
        <JourneyIcon page={item.id} />
        <span>{item.label}</span>
        <LinkArrow />
      </a>)}
    </nav>
    <a className="journey-archive" href={ARCHIVE.href}>
      <JourneyIcon page={ARCHIVE.id} />
      <span>{ARCHIVE.label}</span>
      <span className="archive-count">{ARCHIVE_ITEMS.length}ページ</span>
      <LinkArrow />
    </a>
  </>
}

export function TopicPage({ topic }: { topic: Topic }) {
  return <div className="journey-pending">
    <JourneyIcon page={topic} />
    <span>準備中</span>
  </div>
}

export function ArchivePage() {
  return <nav className="archive-directory" aria-label="保管庫のページ一覧">
    {ARCHIVE_NAV_GROUPS.map(group => <section key={group.label}>
      <div className="archive-group-heading">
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
