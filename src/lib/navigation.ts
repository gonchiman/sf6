export const APP_FIGHTER = 'リュウ'
export const APP_NAME = '研究室'
export const APP_TITLE = APP_FIGHTER + APP_NAME
export const STEAM_PLAYER_COUNT_PAGE_TITLE = 'Steam同時接続数'

function link<Id extends string>(id: Id, label: string, title = label) {
  return { id, label, title, href: `#${id}` } as const
}

export const HOME = link('home', 'ホーム')
export const TOOLS = [
  link('mr-progress', 'MR推移'),
  link('skill-progress', 'スキルの可視化'),
  link('hadoken-lab', '波動拳の研究'),
] as const
export const ARCHIVE = link('archive', '保管庫')
export const APP_NAV_ITEMS = [HOME, ...TOOLS, ARCHIVE] as const

// Keep the original hash of each page when moving it in or out of the archive.
export const ARCHIVE_NAV_GROUPS = [
  { label: '勝率・使用率', items: [
    link('win-rates', '勝率'),
    link('usage-rates', '使用率'),
    link('win-rate-history', '勝率推移'),
    link('win-usage-correlation', '勝率と使用率'),
  ] },
  { label: '統計・推定', items: [
    link('monthly-win-rate-statistics', '月別勝率統計'),
    link('monthly-usage-rate-statistics', '月別使用率統計'),
    link('control-type-ratio', '操作タイプ比率（推定）'),
    link('expected-matches', '期待試合数', 'マスターまでの期待試合数'),
  ] },
  { label: 'ランク・レジェンド', items: [
    link('rank-distribution', 'ランク分布'),
    link('legend-analysis', 'レジェンド帯分析'),
    link('legend-analysis-2', 'レジェンド帯分析2'),
  ] },
  { label: 'キャラクター', items: [
    link('characters', 'キャラ情報'),
    link('character-traits', 'キャラ分類'),
    link('character-releases', 'キャラ実装日'),
  ] },
  { label: 'バトル変更', items: [
    link('balance-adjustments', 'バトル変更一覧'),
    link('adjustment-analysis', 'バトル変更分析'),
  ] },
  { label: 'プレイヤー動向・データ取得', items: [
    link('steam-player-count', STEAM_PLAYER_COUNT_PAGE_TITLE),
    link('new-account-observation', '新規参入観測'),
    link('sample-survey', '標本調査'),
    link('parallel-fetch-test', '並列取得テスト'),
    link('fetch-interval-test', '取得間隔テスト'),
  ] },
]

export const ARCHIVE_ITEMS = ARCHIVE_NAV_GROUPS.map(group => group.items).flat()
export const ALL_PAGES = [...APP_NAV_ITEMS, ...ARCHIVE_ITEMS]

export type MenuPage = (typeof APP_NAV_ITEMS)[number]['id']
export type NavigationPage = (typeof ALL_PAGES)[number]['id']

export function menuPage(page: NavigationPage): MenuPage {
  return APP_NAV_ITEMS.find(item => item.id === page)?.id ?? ARCHIVE.id
}
