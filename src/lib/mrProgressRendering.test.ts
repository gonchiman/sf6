import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { sampleMrHistory, selectMrSeries } from './mrProgress.ts'

test('MR推移は設定と単一の出力を並べ、画面と保存画像で同じ範囲を示す', async t => {
  const server = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)), configFile: false,
    server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error',
    optimizeDeps: { noDiscovery: true, include: [] },
  })
  t.after(() => server.close())
  const { MrProgressPage } = await server.ssrLoadModule('/src/components/MrProgressPage.tsx')
  const { MrProgressChart } = await server.ssrLoadModule('/src/components/MrProgressChart.tsx')
  const html = renderToStaticMarkup(createElement(MrProgressPage))
  assert.match(html, /<h2[^>]*>設定<\/h2>.*表示範囲.*<h2[^>]*>出力<\/h2>/s)
  assert.match(html, /<option value="all" selected="">全1,000戦<\/option>/)
  assert.match(html, /架空データ（1,000戦）/)
  assert.match(html, /ホーム \/ MR推移 \/ 設定の場所をコピー/)
  assert.match(html, /ホーム \/ MR推移 \/ 出力の場所をコピー/)
  assert.match(html, /aria-label="画像を保存"/)
  assert.match(html, /aria-label="グラフ出力へ"/)
  assert.doesNotMatch(html, /準備中|勝敗|<table|role="tab"/)
  assert.equal(html.replace(/<div hidden[^>]*>.*?<\/div>/s, '').match(/<polyline /g)?.length, 1)
  assert.match(html, /viewBox="0 0 960 540"/)

  const series = selectMrSeries(sampleMrHistory, 100)
  for (const imageRef of [undefined, { current: null }]) {
    const svg = renderToStaticMarkup(createElement(MrProgressChart, { series, width: 960, imageRef }))
    assert.match(svg, /ケンのMR推移・ランクマッチ（架空データ）・901〜1,000戦目/)
    assert.equal(svg.match(/<polyline points="([^"]+)"/)?.[1].split(' ').length, 101)
    if (imageRef) assert.match(svg, />ランクマッチ（架空データ）<\/text>/)
  }
})
