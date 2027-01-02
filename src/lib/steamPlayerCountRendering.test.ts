import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer, type ViteDevServer } from 'vite'
import { STEAM_PLAYER_COUNT_GAMES } from './steamPlayerCountGames.ts'
import { steamPlayerCountGameLabel } from './steamPlayerCountGameColors.ts'
import { STEAM_COLLECTION_VERSION } from './steamCollectionVersion.ts'
import type { SteamPlayerCountComparisonState } from './steamPlayerCountComparisonFeed.ts'
import type { SteamPlayerCountAppId, SteamPlayerCountHourlyRow, SteamPlayerCountObservation } from '../types/steamPlayerCount.ts'
import type { SteamPlayerCountGameComparison } from '../types/steamPlayerCountComparison.ts'

let server: ViteDevServer
let Hourly: ComponentType<{ rows: SteamPlayerCountHourlyRow[] }>
let Trend: ComponentType<{ observations: SteamPlayerCountObservation[] }>
let Page: ComponentType<{ initialAppIds?: readonly SteamPlayerCountAppId[] }>
let ComparisonTable: ComponentType<{ comparison: SteamPlayerCountGameComparison }>
let ComparisonView: typeof import('../components/SteamPlayerCountComparisonView.tsx').SteamPlayerCountComparisonView
let VersionDialog: ComponentType<{ onClose: () => void }>
let Filters: ComponentType<import('react').ComponentProps<typeof import('../components/SteamPlayerCountFilters.tsx').SteamPlayerCountFilters>>
let RangeSummary: ComponentType<import('react').ComponentProps<typeof import('../components/SteamPlayerCountFilters.tsx').SteamPlayerCountRangeSummary>>
before(async () => {
  server = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), configFile: false,
    server: { middlewareMode: true, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } })
  const charts = await server.ssrLoadModule('/src/components/SteamPlayerCountCharts.tsx')
  Hourly = charts.SteamPlayerCountHourlyChart
  Trend = charts.SteamPlayerCountTrendChart
  const page = await server.ssrLoadModule('/src/components/SteamPlayerCountPage.tsx')
  Page = page.SteamPlayerCountPage
  const comparison = await server.ssrLoadModule('/src/components/SteamPlayerCountComparisonView.tsx')
  ComparisonTable = comparison.SteamPlayerCountGameComparisonTable
  ComparisonView = comparison.SteamPlayerCountComparisonView
  const versions = await server.ssrLoadModule('/src/components/SteamCollectionVersionHistory.tsx')
  VersionDialog = versions.SteamCollectionVersionDialog
  const filters = await server.ssrLoadModule('/src/components/SteamPlayerCountFilters.tsx')
  Filters = filters.SteamPlayerCountFilters
  RangeSummary = filters.SteamPlayerCountRangeSummary
})
after(async () => { await server?.close() })
const observation = (minute: number, playerCount = 20000): SteamPlayerCountObservation => ({
  id: `sample-${minute}`, observedAt: new Date(Date.UTC(2026, 9, 31, 0, minute)).toISOString(),
  requestStartedAt: new Date(Date.UTC(2026, 9, 31, 0, minute)).toISOString(), playerCount, runId: null, runAttempt: null,
})
const renderTrend = (observations: SteamPlayerCountObservation[]) => renderToStaticMarkup(createElement(Trend, { observations }))

test('hourly comparison, the selection-specific second result and collection history are the three result tabs', () => {
  for (const count of [1, STEAM_PLAYER_COUNT_GAMES.length]) {
    const initialAppIds = STEAM_PLAYER_COUNT_GAMES.slice(0, count).map(game => game.appId)
    const html = renderToStaticMarkup(createElement(Page, { initialAppIds }))
    const tabs = [...html.matchAll(/<button\b([^>]*\brole="tab"[^>]*)>([^<]+)<\/button>/g)]
    assert.deepEqual(tabs.map(match => match[2]), ['時間帯比較', count === 1 ? '観測推移' : '期間比較', '取得履歴'])
    assert.ok(html.includes('ホーム / 保管庫 / Steam同時接続数 / 時間帯比較の場所をコピー"'))
    for (const [index, tab] of tabs.entries()) {
      assert.ok(tab[1].includes(`aria-selected="${index === 0}"`))
      const controls = tab[1].match(/aria-controls="([^"]+)"/)?.[1]
      assert.ok(controls && html.includes(`id="${controls}"`), `missing panel for ${tab[2]}`)
    }
  }
})

test('the page exposes the implementation version and history before observations load for any selection size', () => {
  for (const count of [1, 2]) {
    const initialAppIds = STEAM_PLAYER_COUNT_GAMES.slice(0, count).map(game => game.appId)
    const html = renderToStaticMarkup(createElement(Page, { initialAppIds }))
    assert.match(html, /観測データを読み込み中/)
    assert.ok(html.includes(`取得処理：<strong>実装版 ${STEAM_COLLECTION_VERSION}</strong>`))
    const historyButtons = html.match(/<button[^>]*aria-haspopup="dialog"[^>]*>変更履歴<\/button>/g) ?? []
    assert.equal(historyButtons.length, 1)
    assert.doesNotMatch(historyButtons[0], /disabled/)
    assert.doesNotMatch(html, /稼働中|最新取得版|<dialog/)
  }
})

test('the version dialog has an accessible heading, close action and labelled history table', () => {
  const html = renderToStaticMarkup(createElement(VersionDialog, { onClose: () => {} }))
  const titleId = html.match(/<dialog[^>]*aria-labelledby="([^"]+)"/)?.[1]
  assert.ok(titleId)
  const heading = html.match(/<h2[^>]*>取得処理の変更履歴<\/h2>/)?.[0]
  assert.ok(heading?.includes(`id="${titleId}"`))
  assert.match(heading, /tabindex="-1"/)
  assert.match(html, /<button[^>]*type="button"[^>]*>閉じる<\/button>/)
  assert.match(html, /role="region" aria-label="取得処理の変更履歴" tabindex="0"/)
  assert.match(html, /<caption[^>]*>取得処理の版・コミット日時・変更内容<\/caption>/)
  for (const label of ['版', 'コミット日時（JST）', '変更内容']) {
    assert.ok(html.includes(`<th scope="col">${label}</th>`))
  }
  assert.doesNotMatch(html, /稼働中|最新取得版/)
})

test('history includes the current release, both v2 changes and four retrospective releases', () => {
  const html = renderToStaticMarkup(createElement(VersionDialog, { onClose: () => {} }))
  const rows = html.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1].match(/<tr>[\s\S]*?<\/tr>/g) ?? []
  assert.equal(rows.length, 7)
  const expected = [
    ['v3', '2026-12-11T16:48:24+09:00', '987e5eb'],
    ['v2', '2026-11-05T19:28:01+09:00', '95a35bf'],
    ['v2', '2026-11-05T18:42:49+09:00', 'c07e354'],
    ['v1', '2026-11-02T17:31:21+09:00', '528819d'],
    ['v0.3', '2026-11-02T13:32:22+09:00', '6fe802d'],
    ['v0.2', '2026-11-01T12:32:43+09:00', 'dd50d56'],
    ['v0.1', '2026-10-31T19:33:09+09:00', '14b0e36'],
  ]
  for (const [index, [version, committedAt, shortSha]] of expected.entries()) {
    const row = rows[index]
    assert.ok(row.includes(`<th scope="row">${version}`))
    assert.ok(row.includes(`dateTime="${committedAt}"`))
    const commitLink = row.match(/<a[^>]*href="https:\/\/github.com\/gonchiman\/sf6\/commit\/([a-f0-9]{40})"[^>]*>/)
    assert.ok(commitLink)
    assert.ok(commitLink[1].startsWith(shortSha))
    assert.match(commitLink[0], /target="_blank" rel="noreferrer"/)
    assert.equal(row.includes('後付けの版名'), index >= 3)
  }
  assert.equal((html.match(/後付けの版名/g) ?? []).length, 4)
})

function assertGameSelection(html: string, selectedAppIds: readonly SteamPlayerCountAppId[]) {
  const multiple = selectedAppIds.length > 1
  assert.match(html, /role="group"[^>]*aria-label="ゲームの選び方"/)
  const gameLabelId = html.match(/<span[^>]*id="([^"]+)"[^>]*>ゲーム<\/span>/)?.[1]
  assert.ok(html.includes('role="group" aria-label="ゲーム"') ||
    (gameLabelId && html.includes(`role="group" aria-labelledby="${gameLabelId}"`)), 'game button group has an accessible name')
  const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []
  const findButton = (label: string) => buttons.find(button => button.includes(`>${label}<`))
  for (const [label, pressed] of [['単独表示', !multiple], ['複数選択', multiple]] as const) {
    assert.ok(findButton(label)?.includes(`aria-pressed="${pressed}"`), label)
  }
  for (const label of ['全選択', 'SF6のみ']) {
    assert.equal(Boolean(findButton(label)), multiple, label)
  }
  for (const game of STEAM_PLAYER_COUNT_GAMES) {
    const label = steamPlayerCountGameLabel(game.appId)
    const button = findButton(label)
    assert.ok(button, label)
    const pressed = selectedAppIds.includes(game.appId)
    assert.ok(button.includes(`aria-pressed="${pressed}"`), label)
    if (!multiple) assert.ok(button.includes(`aria-label="${label}のみ表示"`), label)
    assert.doesNotMatch(button, /\sdisabled(?:=|\s|>)|aria-disabled="true"/)
  }
  assert.doesNotMatch(html, /<select[^>]*aria-label="ゲーム"|>ゲーム別<|>ゲーム比較</)
}

function assertSharedPeriodControls(html: string) {
  assert.equal((html.match(/>表示条件<\/h2>/g) ?? []).length, 1)
  const periodControls = html.match(/<select[^>]*aria-label="期間"[^>]*>.*?<\/select>/g) ?? []
  assert.equal(periodControls.length, 1)
  assert.deepEqual(Array.from(periodControls[0].matchAll(/<option[^>]*>([^<]+)<\/option>/g), match => match[1]),
    ['直近24時間', '直近7日', '直近30日', '全期間', '日付指定'])
  assert.match(periodControls[0], /<option[^>]*value="24h"[^>]*selected="">直近24時間<\/option>/)
  const periodIndex = html.indexOf('aria-label="期間"')
  const weekdayIndex = html.indexOf('aria-label="曜日"')
  const loadingIndex = html.indexOf('観測データを読み込み中')
  const rangeIndex = html.indexOf('<dt>表示期間</dt>')
  assert.ok(periodIndex >= 0 && periodIndex < weekdayIndex && weekdayIndex < loadingIndex && loadingIndex < rangeIndex)
  assert.doesNotMatch(html, /aria-label="開始日"|aria-label="終了日"|日付の候補|>今日<|>昨日</)
}

test('the page defaults to SF6 with one shared selector and period controls during loading', () => {
  const html = renderToStaticMarkup(createElement(Page))
  assertGameSelection(html, [1364780])
  assertSharedPeriodControls(html)
  assert.match(html, /Street Fighter 6の観測データを読み込み中/)
  assert.match(html, /<dt>データ範囲<\/dt><dd>読込中<\/dd>/)
})

test('every selected game has its own source and loading state without another game’s counts', () => {
  for (const game of STEAM_PLAYER_COUNT_GAMES) {
    const html = renderToStaticMarkup(createElement(Page, { initialAppIds: [game.appId] }))
    assertGameSelection(html, [game.appId])
    assert.ok(html.includes(`href="${game.sourceUrl}"`))
    for (const other of STEAM_PLAYER_COUNT_GAMES.filter(item => item.appId !== game.appId)) {
      assert.ok(!html.includes(`href="${other.sourceUrl}"`))
    }
    assert.ok(html.includes(`${game.label}の観測データを読み込み中`))
    assert.doesNotMatch(html, /<strong>\d[\d,]* 人<\/strong>|最終観測|公開日時/)
  }
})

test('two selected games use the same controls and report a common data range', () => {
  const initialAppIds = STEAM_PLAYER_COUNT_GAMES.slice(0, 2).map(game => game.appId)
  const html = renderToStaticMarkup(createElement(Page, { initialAppIds }))
  assertGameSelection(html, initialAppIds)
  assertSharedPeriodControls(html)
  assert.match(html, /<dt>共通データ範囲<\/dt><dd>読込中<\/dd>/)
  assert.match(html, /観測データを読み込み中/)
})

test('the separate range summary preserves exact time bounds and date presets stay inside custom selection', () => {
  const props = { dayType: 'all' as const, onDayTypeChange: () => {}, onSelectionChange: () => {},
    range: { from: '2026-11-04', to: '2026-11-05' }, now: new Date('2026-11-05T13:30:00.000Z') }
  const rangeProps = { range: props.range, now: props.now, dataRange: null, status: 'error' as const }
  for (const [selection, start] of [['24h', '2026-11-04'], ['7d', '2026-10-29'], ['30d', '2026-10-06']] as const) {
    const rolling = renderToStaticMarkup(createElement(Filters, { ...props, selection }))
    assert.doesNotMatch(rolling, /type="date"|日付の候補|>今日<|>昨日<|<dt>表示期間<\/dt>/)
    const summary = renderToStaticMarkup(createElement(RangeSummary, { ...rangeProps, selection }))
    assert.ok(summary.includes(`<time dateTime="${start}T13:30:00.000Z">${start.replaceAll('-', '/')} 22:30</time>`))
    assert.ok(summary.includes('<time dateTime="2026-11-05T13:30:00.000Z">2026/11/05 22:30 JST</time>'))
    assert.match(summary, /読込失敗/)
  }
  const today = { from: '2026-11-05', to: '2026-11-05' }
  const calendarSummary = renderToStaticMarkup(createElement(RangeSummary, { ...rangeProps, selection: 'today', range: today }))
  assert.match(calendarSummary, /<dt>表示期間<\/dt><dd>2026\/11\/05<\/dd>/)
  assert.doesNotMatch(calendarSummary, /<time/)
  const calendar = renderToStaticMarkup(createElement(Filters, { ...props, selection: 'today', range: today }))
  assert.match(calendar, /<option[^>]*value="custom"[^>]*selected="">日付指定<\/option>/)
  assert.match(calendar, /<button[^>]*aria-pressed="true"[^>]*>今日<\/button>/)
  const custom = renderToStaticMarkup(createElement(Filters, { ...props, selection: props.range }))
  const customSummary = renderToStaticMarkup(createElement(RangeSummary, { ...rangeProps, selection: props.range }))
  assert.match(customSummary, /<dt>表示期間<\/dt><dd>2026\/11\/04 〜 2026\/11\/05<\/dd>/)
  assert.match(custom, /aria-label="開始日"[^>]*value="2026-11-04"/)
  assert.match(custom, /aria-label="終了日"[^>]*value="2026-11-05"/)
  assert.match(custom, /role="group" aria-label="日付の候補"/)
  for (const label of ['今日', '昨日']) assert.match(custom, new RegExp(`<button[^>]*aria-pressed="false"[^>]*>${label}</button>`))
  const yesterday = renderToStaticMarkup(createElement(Filters, { ...props, selection: { from: '2026-11-04', to: '2026-11-04' } }))
  assert.match(yesterday, /<button[^>]*aria-pressed="true"[^>]*>昨日<\/button>/)
})

test('the comparison table distinguishes zero from missing means and retains shared coverage', () => {
  const hourly: SteamPlayerCountHourlyRow[] = [
    { hour: 9, mean: null, validDays: 1, totalDays: 2, observedSlots: 4, expectedSlots: 8 },
    { hour: 10, mean: null, validDays: 0, totalDays: 2, observedSlots: 3, expectedSlots: 8 },
  ]
  const comparison: SteamPlayerCountGameComparison = {
    hourly, commonDays: 1, commonHours: 1, commonSlots: 4, expectedSlots: 16, totalDays: 2,
    series: STEAM_PLAYER_COUNT_GAMES.map((game, index) => ({
      game, hourly: hourly.map(row => ({ ...row, mean: row.hour === 9 ? index * 100 : null })),
      periodMean: index * 100, peak: index * 100,
    })),
  }
  const html = renderToStaticMarkup(createElement(ComparisonTable, { comparison }))
  const header = html.match(/<thead>[\s\S]*?<\/thead>/)?.[0]
  assert.ok(header)
  for (const label of ['時間帯（JST）', 'SF6', 'TEKKEN 8', 'GGST', 'GBVSR', 'KOF XV', '平均（人）', '共通比較日数', '共通観測／予定']) {
    assert.ok(header.includes(label))
  }
  const zeroRow = html.match(/<tr><th scope="row">09時台<\/th>[\s\S]*?<\/tr>/)?.[0]
  assert.ok(zeroRow)
  assert.match(zeroRow, /<td>0<\/td>/)
  assert.match(zeroRow, /<td>1 \/ 2 日<\/td><td>4 \/ 8 区間<\/td>/)
  assert.doesNotMatch(zeroRow, /算出不可/)
  const missingRow = html.match(/<tr><th scope="row">10時台<\/th>[\s\S]*?<\/tr>/)?.[0]
  assert.ok(missingRow)
  assert.equal((missingRow.match(/算出不可/g) ?? []).length, 5)
  assert.match(missingRow, /<td>0 \/ 2 日<\/td><td>3 \/ 8 区間<\/td>/)
})

test('hourly formats share their observations while the table keeps actual people on an indexed chart selection', () => {
  const date = '2026-10-31'
  const range = { from: date, to: date }
  const now = new Date('2026-10-31T02:00:00Z')
  const entries = STEAM_PLAYER_COUNT_GAMES.slice(0, 2).map((game, index) => ({
    game, observations: [7, 22, 37, 52].map(minute => observation(minute, (index + 1) * 800)),
    publication: { source: 'history' as const, baseUrl: '', manifest: {
      schemaVersion: 1 as const, appId: game.appId, sourceUrl: game.sourceUrl, generatedAt: now.toISOString(), days: [],
    } },
  }))
  const state: SteamPlayerCountComparisonState = {
    status: 'ready', range, dataRange: range, comparisonRange: range, now, entries, refreshError: false, failedAppIds: [],
  }
  const props = { state, tab: 'hourly' as const, selection: '24h' as const, dayType: 'all' as const, scale: 'index' as const,
    metric: 'mean' as const, onMetricChange: () => {}, onScaleChange: () => {}, onHourlyViewChange: () => {} }
  const chart = renderToStaticMarkup(createElement(ComparisonView, { ...props, hourlyView: 'chart' }))
  assert.match(chart, /aria-pressed="true">グラフ<\/button>/)
  assert.match(chart, /aria-pressed="true">各ゲーム平均＝100<\/button>/)
  const table = renderToStaticMarkup(createElement(ComparisonView, { ...props, hourlyView: 'table' }))
  assert.match(table, /aria-pressed="true">表<\/button>/)
  assert.doesNotMatch(table, /aria-label="折れ線の表示尺度"|指数の基準/)
  assert.match(table, /<th scope="row">09時台<\/th><td>800<\/td><td>1,600<\/td><td>1 \/ 1 日<\/td><td>4 \/ 4 区間<\/td>/)
  for (const html of [chart, table]) assert.match(html, /共通観測 1 日・1 時間（4 区間）/)
})

test('unavailable hourly means stay missing while a verified zero remains visible', () => {
  const rows = Array.from({ length: 24 }, (_, hour) => ({ hour, mean: null, validDays: 0,
    totalDays: 1, observedSlots: 0, expectedSlots: 4 })) as SteamPlayerCountHourlyRow[]
  const empty = renderToStaticMarkup(createElement(Hourly, { rows }))
  assert.match(empty, /対象期間の観測がありません/)
  assert.match(empty, /算出不可/)
  rows[9].observedSlots = 3
  assert.match(renderToStaticMarkup(createElement(Hourly, { rows })), /4区間が揃った時間帯はありません/)
  rows[9] = { ...rows[9], mean: 0, validDays: 1, observedSlots: 4 }
  const zero = renderToStaticMarkup(createElement(Hourly, { rows }))
  assert.match(zero, /平均 0 人/)
  assert.doesNotMatch(zero, /4区間が揃った時間帯はありません|NaN|Infinity/)
})

test('the first real observation has its timestamp and count, including a true zero', () => {
  const html = renderTrend([observation(7, 0)])
  assert.match(html, /2026\/10\/31 9:07 JST/)
  assert.match(html, /<strong>0 人<\/strong>/)
  assert.match(html, /steam-player-count-selected-point/)
  assert.doesNotMatch(html, /NaN|Infinity|対象期間の観測がありません/)
  assert.match(renderTrend([]), /対象期間の観測がありません/)
})

test('missing quarter-hour slots break the trend and dense complete histories do not create a dot per reading', () => {
  const gap = renderTrend([observation(7), observation(22), observation(52)])
  assert.equal((gap.match(/class="steam-player-count-line"/g) ?? []).length, 2)
  const complete = renderTrend(Array.from({ length: 96 }, (_, index) => observation(7 + 15 * index)))
  assert.equal((complete.match(/class="steam-player-count-line"/g) ?? []).length, 1)
  assert.equal((complete.match(/<circle /g) ?? []).length, 1)
})
