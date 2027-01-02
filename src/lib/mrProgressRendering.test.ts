import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { mrMatchPage, sampleMrHistory, selectMrSeries } from './mrProgress.ts'
import type { BattleMatch } from './mrBattleLog.ts'
import { tableImageLayout } from './tableImageLayout.ts'
import { pngDimensions } from './saveChartPng.ts'

test('MR推移は設定と単一の出力を並べ、画面と保存画像で同じ範囲を示す', async t => {
  const server = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)), configFile: false,
    server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error',
    optimizeDeps: { noDiscovery: true, include: [] },
  })
  t.after(() => server.close())
  const { MrProgressPage } = await server.ssrLoadModule('/src/components/MrProgressPage.tsx')
  const { MrRatingInput } = await server.ssrLoadModule('/src/components/MrRatingInput.tsx')
  const saved = { values: [1500, 1508, 1499], isSample: false }
  const renderInput = (history: typeof saved, recording: object) =>
    renderToStaticMarkup(createElement(MrRatingInput, { history, recording, onShow() {}, onClose() {} }))
  const browser = renderInput({ values: [], isSample: true }, { folders: true })
  assert.match(browser, /保存先を選択/)
  assert.doesNotMatch(browser, /保存して表示|追加して保存/)
  const registered = renderInput(saved, { saved, store: { label: 'OD LAB / MR推移 / ken.json' }, save() {} })
  assert.match(registered, /ken.json.*試合を追加.*全試合を編集.*最終MR 1,499.*追加して保存/s)
  assert.doesNotMatch(registered, /1500 1508 1499/)
  const manual = renderInput(saved, { manual: true })
  assert.match(manual, /記録を開く.*1500 1508 1499.*JSONを保存して表示/s)
  const { MrProgressChart } = await server.ssrLoadModule('/src/components/MrProgressChart.tsx')
  const html = renderToStaticMarkup(createElement(MrProgressPage))
  assert.match(html, /<h2[^>]*>設定<\/h2>.*表示範囲.*<h2[^>]*>出力<\/h2>/s)
  assert.match(html, /<option value="all" selected="">全1,000戦<\/option>/)
  assert.match(html, /架空データ（1,000戦）/)
  assert.match(html, /ホーム \/ MR推移 \/ 設定の場所をコピー/)
  assert.match(html, /ホーム \/ MR推移 \/ 出力 \/ グラフの場所をコピー/)
  assert.match(html, /role="tablist" aria-label="MR推移の表示形式"/)
  for (const id of ['chart', 'table']) {
    assert.ok(html.includes(`id="mr-view-tab-${id}" aria-selected="${id === 'chart'}" aria-controls="mr-view-panel-${id}"`))
    assert.ok(html.includes(`id="mr-view-panel-${id}" aria-labelledby="mr-view-tab-${id}"`))
  }
  assert.match(html, /aria-label="画像を保存"/)
  assert.match(html, /aria-label="グラフ出力へ"/)
  assert.doesNotMatch(html, /準備中|勝敗|<table/)
  assert.equal(html.replace(/<div hidden[^>]*>.*?<\/div>/s, '').match(/<polyline /g)?.length, 1)
  assert.match(html, /viewBox="0 0 960 540"/)

  const series = selectMrSeries(sampleMrHistory, 100)
  for (const imageRef of [undefined, { current: null }]) {
    const svg = renderToStaticMarkup(createElement(MrProgressChart, { series, width: 960, imageRef }))
    assert.match(svg, /ケンのMR推移・ランクマッチ（架空データ）・901〜1,000戦目/)
    assert.equal(svg.match(/<polyline points="([^"]+)"/)?.[1].split(' ').length, 101)
    if (imageRef) assert.match(svg, />ランクマッチ（架空データ）<\/text>/)
  }

  const { MrProgressTable } = await server.ssrLoadModule('/src/components/MrProgressTable.tsx')
  const { MrProgressExport } = await server.ssrLoadModule('/src/components/MrProgressExport.tsx')
  const ryu = { ...selectMrSeries(saved, 'all'), characterName: 'リュウ' }
  const ryuPage = mrMatchPage(ryu)
  for (const rows of [undefined, ryuPage.rows]) {
    const output = renderToStaticMarkup(createElement(MrProgressExport, { series: ryu, rows }))
    assert.match(output, /リュウのMR推移/)
    assert.doesNotMatch(output, /ケン|架空データ/)
  }
  const ryuTable = renderToStaticMarkup(createElement(MrProgressTable, { ...ryuPage, characterName: 'リュウ', onPage() {} }))
  assert.match(ryuTable, /リュウの試合ごとのMR/)
  const player = { playerId: '1234567890', character: 'ryu' }
  const input = renderInput(saved, { player, saved, save() {} })
  assert.match(input, /リュウのMRを入力.*1234567890.*追加して保存/s)
  assert.doesNotMatch(input, /ケン|架空データ/)
  const page = mrMatchPage(series)
  await t.test('記録の区切りをグラフ・表・保存用SVGに反映し、架空の試合や増減を作らない', () => {
    const segmented = selectMrSeries({ ...saved, gaps: [{ match: 2, before: 1490 }] }, 'all')
    const page = mrMatchPage(segmented)
    for (const imageRef of [undefined, { current: null }]) {
      const chart = renderToStaticMarkup(createElement(MrProgressChart, { series: segmented, width: 960, imageRef }))
      assert.equal(chart.match(/<polyline /g)?.length, 2)
      assert.match(chart, /記録試合数（戦）.*>欠測</)
    }
    const screen = renderToStaticMarkup(createElement(MrProgressTable, { ...page, onPage() {} }))
    const png = renderToStaticMarkup(createElement(MrProgressExport, { series: segmented, rows: page.rows }))
    for (const content of [screen, png]) assert.match(content, /1戦目.*1,508.*>欠測<.*2戦目.*1,490.*1,499.*\+9/)
    assert.match(png, /viewBox="0 0 960 240"/)
    assert.equal(screen.match(/scope="row"/g)?.length, 2)
  })
  const table = renderToStaticMarkup(createElement(MrProgressTable, { ...page, onPage: () => {} }))
  const image = renderToStaticMarkup(createElement(MrProgressExport, { series, rows: page.rows }))
  assert.equal(table.match(/scope="row"/g)?.length, 10)
  assert.equal(table.match(/scope="col"/g)?.length, 4)
  assert.match(image, /aria-label="表の画像出力へ"/)
  assert.match(image, /架空データ.*901〜1,000戦目.*991〜1,000戦目/)
  for (const content of [table, image]) {
    assert.match(content, /試合前MR.*試合後MR.*増減（MR）/)
    assert.match(content, /991戦目.*1,717.*1,726.*\+9.*1,000戦目.*1,735.*1,728.*−7/)
  }
  const one = selectMrSeries({ values: [1500, 1500], isSample: false }, 'all')
  const single = renderToStaticMarkup(createElement(MrProgressExport, { series: one, rows: mrMatchPage(one).rows }))
  assert.match(single, /viewBox="0 0 960 180"/)
  assert.doesNotMatch(single, /架空データ|<polyline/)

  await t.test('対戦情報付きの画像は一覧と同じ9列を使い、名前や展開した内容を含めない', async () => {
    const match: BattleMatch = {
      playedAt: '2024-02-29T23:04+09:00', observedAt: '2024-03-01T00:00:00.000Z',
      mode: 'ranked', result: 'win', side: 'right', replayViews: 42, mrAfter: 1508,
      player: { name: '記録対象の名前', character: 'リュウ', control: 'classic', rank: 'MASTER', platform: 'Steam', mr: 1500 },
      opponent: { name: '相手の名前', character: 'イングリッド', control: 'modern', rank: 'MASTER', platform: 'CrossPlatform', mr: 1517 },
    }
    const page = mrMatchPage({ ...ryu, battles: [match] })
    const screen = renderToStaticMarkup(createElement(MrProgressTable, { ...page, characterName: 'リュウ', onPage() {} }))
    assert.equal(screen.match(/scope="col"/g)?.length, 9)
    assert.equal(screen.match(/scope="colgroup"/g)?.length, 2)
    assert.match(screen, /aria-label="1戦目の詳細" aria-expanded="false"/)
    assert.doesNotMatch(screen, /2戦目の詳細|記録対象の名前|相手の名前/)
    const output = renderToStaticMarkup(createElement(MrProgressExport, { series: ryu, rows: page.rows }))
    assert.match(output, /viewBox="0 0 960 220"/)
    assert.match(output, /Buckler.*2024\/02\/29（日本時間）/)
    assert.match(output, /対戦相手.*リュウのMR.*対戦日時.*勝敗.*キャラ.*操作.*試合前MR.*試合前.*試合後.*増減/)
    for (const content of [screen, output]) {
      assert.match(content, /1戦目.*02\/29 23:04.*勝.*イングリッド.*モダン.*1,517.*1,500.*1,508.*\+8/)
      assert.match(content, /2戦目.*未取得.*1,508.*1,499.*−9/)
    }
    assert.doesNotMatch(output, /記録対象の名前|相手の名前|MASTER|Steam|CrossPlatform|再生|42回/)
    const gapSeries = { ...ryu, firstMatch: 11, battles: [match], hasGaps: true, gaps: [{ match: 11, before: 1500 }] }
    const gapPage = mrMatchPage(gapSeries)
    const gapScreen = renderToStaticMarkup(createElement(MrProgressTable, { ...gapPage, onPage() {} }))
    const gapPng = renderToStaticMarkup(createElement(MrProgressExport, { series: gapSeries, rows: gapPage.rows }))
    for (const content of [gapScreen, gapPng]) assert.match(content, />欠測<.*11戦目.*イングリッド.*1,500.*1,508.*\+8/)
    assert.match(gapScreen, /colSpan="9">欠測</i)

    const characterImage = (character: string) => {
      const battle = { ...match, opponent: { ...match.opponent, character } }
      const rows = [{ ...page.rows[0], battle }]
      return renderToStaticMarkup(createElement(MrProgressExport, { series: ryu, rows }))
    }
    const manifest = JSON.parse(await readFile(new URL('../../public/data/characters/index.json', import.meta.url), 'utf8'))
    for (const { name } of manifest.characters) {
      const png = characterImage(name)
      assert.ok(png.includes('>' + name + '</text>'))
      assert.match(png, /viewBox="0 0 960 180"/)
    }
    const oversized = characterImage('長'.repeat(128))
    assert.match(oversized, /role="alert".*列幅/)
    assert.doesNotMatch(oversized, /画像を保存|<svg/)
  })
})

test('表は1〜10戦を自然な高さで2倍出力し、空ページや上限を超える画像を拒否する', () => {
  for (let n = 1; n <= 10; n++) {
    for (const battles of [false, true]) {
      const layout = tableImageLayout(n, battles)
      assert.deepEqual(pngDimensions(layout), { width: 1920, height: 280 + 80 * n })
      assert.equal(layout.columns.length, battles ? 9 : 4)
      assert.equal(layout.columns.reduce((sum, c) => sum + c.width, 0), layout.tableWidth)
      assert.equal(layout.headerHeight + n * layout.rowHeight, layout.tableHeight)
    }
  }
  for (const n of [0, 11, 1.5, NaN]) assert.throws(() => tableImageLayout(n), RangeError)
  for (const gaps of [-1, 1.5, NaN, 11]) assert.throws(() => tableImageLayout(10, true, gaps), RangeError)
  const crowded = tableImageLayout(10, true, 10)
  assert.deepEqual(pngDimensions(crowded), { width: 1920, height: 1080 })
  assert.equal(crowded.headerHeight + 10 * (crowded.rowHeight + crowded.gapHeight), crowded.tableHeight)
  for (const [width, height] of [[0, 4], [960, 541], [961, 1], [960, NaN]]) {
    assert.throws(() => pngDimensions({ width, height }), RangeError)
  }
})
