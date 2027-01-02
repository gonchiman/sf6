import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { ARCHIVE, HOME, TOOLS } from './navigation.ts'
import { initialSteamHome } from './steamHome.ts'
import { steamTrendSegments } from './steamPlayerCount.ts'

test('ホームのツール一覧を保ち、SF6だけの同時接続数と推移を選択操作なしで参照できる', async t => {
  const server = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)), configFile: false,
    server: { middlewareMode: true, watch: null }, appType: 'custom', logLevel: 'error',
    optimizeDeps: { noDiscovery: true, include: [] },
  })
  t.after(() => server.close())
  const { HomePage } = await server.ssrLoadModule('/src/components/JourneyPages.tsx')
  const { AppShell } = await server.ssrLoadModule('/src/components/AppShell.tsx')
  const html = renderToStaticMarkup(createElement(AppShell, {
    activePage: HOME.id, title: HOME.title, children: createElement(HomePage),
  }))
  assert.equal(html.match(/<h1\b/g)?.length, 1)
  assert.match(html, /<h1>ホーム<\/h1>/)
  assert.equal(html.match(/aria-label="OD LAB ホーム"/g)?.length, 2)
  assert.equal(html.match(/<img [^>]*src="[^"]*\/od-lab\.svg"/g)?.length, 2)
  assert.match(html, /aria-controls="app-sidebar" aria-expanded="false"/)
  assert.equal(html.match(/の場所をコピー"/g)?.length, 3)
  assert.match(html, /aria-label="ホーム \/ ツール一覧の場所をコピー"/)
  assert.match(html, /aria-label="ホーム \/ Steam同時接続数の場所をコピー"/)
  assert.match(html, /aria-label="ホーム \/ Steam同時接続数 \/ 観測推移の場所をコピー"/)

  const main = html.slice(html.indexOf('<main'))
  assert.match(main, /<h2[^>]*>ツール一覧<\/h2>/)
  assert.doesNotMatch(main, /研究テーマ/)
  const links = (markup: string) => Array.from(markup.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g),
    ([, href, label]) => [href, label])
  const tools = TOOLS.map(item => [item.href, item.label])
  assert.deepEqual(links(main.split('</ul>')[0]), tools)
  assert.deepEqual(links(main.split('</nav>')[0]), [...tools, [ARCHIVE.href, ARCHIVE.label]])
  assert.match(main, /href="#steam-player-count\/sf6" aria-label="SF6の観測推移の詳細">詳細/)
  assert.doesNotMatch(main, /推移を表示するゲーム|aria-pressed=|TEKKEN|GGST|GBVSR|KOF XV/)
  assert.match(main, /Street Fighter 6/)
  assert.match(main, /<h3[^>]*>観測推移/)
  assert.match(main, /直近24時間/)
  assert.match(main, /disabled=""[^>]*aria-label="画像を保存"/)

  const { SteamHomePanel } = await server.ssrLoadModule('/src/components/SteamHome.tsx')
  const state = initialSteamHome(new Date('2027-01-02T12:00:00Z'))
  const rows = ['10:07', '10:22', '11:22', '11:37'].map((at, index) => {
    const observedAt = '2027-01-02T' + at + ':00.000Z'
    return { id: at, observedAt, requestStartedAt: observedAt, playerCount: 3 - index, runId: null, runAttempt: null }
  })
  state.item = { ...state.item, observations: rows, status: 'ready', latest: rows.at(-1)! }
  const panel = renderToStaticMarkup(createElement(SteamHomePanel, state))
  assert.match(panel, /<strong>0<\/strong> 人/)
  assert.match(panel, /20:37 JST/)
  assert.match(panel, /SF6のSteam同時接続数・直近24時間/)
  assert.doesNotMatch(panel, /更新確認失敗|最終観測から90分以上|同梱データ/)
  assert.equal(panel.split('<div hidden')[0].match(/<polyline /g)?.length, 2)
  assert.match(panel, /viewBox="0 0 960 540"/)

  state.item = { ...state.item, observations: [rows[0]], latest: rows[0], bundled: true, refreshError: true }
  const stale = renderToStaticMarkup(createElement(SteamHomePanel, state))
  assert.match(stale, /更新確認失敗/)
  assert.match(stale, /同梱データ/)
  assert.match(stale, /最終観測から90分以上/)
  state.item = { ...initialSteamHome(state.now).item, status: 'error' }
  const failed = renderToStaticMarkup(createElement(SteamHomePanel, state))
  assert.match(failed, /読込失敗/)
  assert.doesNotMatch(failed, /<strong>0<\/strong>/)
})

test('推移は欠測をまたがず、単独の観測や日付をまたぐ連続値を残す', () => {
  const points = [0, 1, 3, 5, 6].map(i => ({ time: Date.parse('2027-01-02T14:52Z') + i * 900_000 }))
  assert.deepEqual(steamTrendSegments(points), [points.slice(0, 2), [points[2]], points.slice(3)])
  assert.deepEqual(steamTrendSegments([]), [])
})
