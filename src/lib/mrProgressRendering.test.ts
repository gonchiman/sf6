import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { mrMatchPage, sampleMrHistory, selectMrSeries } from './mrProgress.ts'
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
  const page = mrMatchPage(series)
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
})

test('表は1〜10戦を自然な高さで2倍出力し、空ページや上限を超える画像を拒否する', () => {
  for (let n = 1; n <= 10; n++) {
    assert.deepEqual(pngDimensions(tableImageLayout(n)), { width: 1920, height: 280 + 80 * n })
  }
  for (const n of [0, 11, 1.5, NaN]) assert.throws(() => tableImageLayout(n), RangeError)
  for (const [width, height] of [[0, 4], [960, 541], [961, 1], [960, NaN]]) {
    assert.throws(() => pngDimensions({ width, height }), RangeError)
  }
})
