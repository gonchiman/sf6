import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { ARCHIVE, HOME, TOOLS } from './navigation.ts'

test('ホームにはツール一覧と保管庫へのリンクを表示し、一覧の場所を1か所からコピーできる', async t => {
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
  assert.equal(html.match(/aria-label="OVER DRIVE LAB ホーム"/g)?.length, 2)
  assert.equal(html.match(/<img [^>]*src="[^"]*\/over-drive-lab\.svg"/g)?.length, 2)
  assert.match(html, /aria-controls="app-sidebar" aria-expanded="false"/)
  assert.equal(html.match(/の場所をコピー"/g)?.length, 1)
  assert.match(html, /aria-label="ホーム \/ ツール一覧の場所をコピー"/)

  const main = html.slice(html.indexOf('<main'))
  assert.match(main, /<h2[^>]*>ツール一覧<\/h2>/)
  assert.doesNotMatch(main, /研究テーマ/)
  const links = (markup: string) => Array.from(markup.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g),
    ([, href, label]) => [href, label])
  const tools = TOOLS.map(item => [item.href, item.label])
  assert.deepEqual(links(main.split('</ul>')[0]), tools)
  assert.deepEqual(links(main), [...tools, [ARCHIVE.href, ARCHIVE.label]])
})
