import { timestampLabel } from '../lib/dateTime'
import { HOME, STEAM_PLAYER_COUNT_PAGE_TITLE } from '../lib/navigation'
import { steamTrendHash } from '../lib/routes'
import type { SteamHomeGame } from '../lib/steamHome'
import { STEAM_PLAYER_COUNT_STALE_MS } from '../lib/steamPlayerCount'
import { steamPlayerCountGameLabel } from '../lib/steamPlayerCountGameColors'
import { useSteamHome } from '../lib/useSteamHome'
import { ElementLocationCopyButton } from './ElementLocationCopyButton'
import { SteamHomeTrend } from './SteamHomeTrend'
import { steamPlayerCountNumber } from './SteamPlayerCountCharts'
import './SteamHome.css'

const panelLocation = [HOME.title, STEAM_PLAYER_COUNT_PAGE_TITLE]

export function SteamHomePanel({ now, item }: { now: Date; item: SteamHomeGame }) {
  const { game, latest, refreshError, bundled, status } = item
  const stale = latest && now.getTime() - Date.parse(latest.observedAt) > STEAM_PLAYER_COUNT_STALE_MS
  const empty = status === 'loading' ? '読込中' : status === 'error' ? '読込失敗' : '未取得'

  return <section className="steam-home" aria-labelledby="steam-home-title">
    <div className="directory-heading">
      <h2 id="steam-home-title">{STEAM_PLAYER_COUNT_PAGE_TITLE}</h2>
      <a href={steamTrendHash(game)} aria-label={`${steamPlayerCountGameLabel(game.appId)}の観測推移の詳細`}>
        詳細<span aria-hidden="true">→</span>
      </a>
      <ElementLocationCopyButton segments={panelLocation} />
    </div>
    <div className="steam-home-reading" role="status">
      <span className="steam-home-name">{game.label}</span>
      <span className="steam-home-count">
        {latest ? <><strong>{steamPlayerCountNumber(latest.playerCount)}</strong> 人</> : empty}
      </span>
      {latest && <time dateTime={latest.observedAt}>{timestampLabel(latest.observedAt)}</time>}
      {refreshError && <span className="steam-home-warning">更新確認失敗</span>}
      {bundled && <span className="steam-home-warning">同梱データ</span>}
      {stale && <span className="steam-home-warning">最終観測から90分以上</span>}
    </div>
    <SteamHomeTrend item={item} now={now} parentLocation={panelLocation} />
  </section>
}

export function SteamHome() {
  const state = useSteamHome()
  return <SteamHomePanel {...state} />
}
