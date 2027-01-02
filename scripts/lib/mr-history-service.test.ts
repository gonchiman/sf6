import assert from 'node:assert/strict'
import { link, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import test, { type TestContext } from 'node:test'
import { formatMrFile, MR_FILE_MAX_BYTES } from '../../src/lib/mrHistoryFile.ts'
import { createMrHistoryMiddleware } from './mr-history-service.ts'

const first = formatMrFile([1500, 1509])
const second = formatMrFile([1500, 1509, 1501])
const read = { action: 'read' }
const save = (expected: string | null, content: string) => ({ action: 'save', expected, content })

async function fixture(t: TestContext) {
  const documents = await mkdtemp(join(tmpdir(), 'od-lab-mr-'))
  t.after(() => rm(documents, { recursive: true, force: true }))
  const folder = join(documents, 'OD LAB', 'MR推移')
  const path = join(folder, 'ken.json')
  // A fresh middleware per request also exercises saves from separate servers.
  async function send(payload: unknown, headers: Record<string, string> = {}, remote = '127.0.0.1', url = '/sf6/__mr-history') {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(payload))]), {
      method: 'POST', url, socket: { remoteAddress: remote, localPort: 5179 },
      headers: { host: '127.0.0.1:5179', origin: 'http://127.0.0.1:5179',
        'content-type': 'application/json', 'x-od-lab-mr': '1', ...headers },
    }) as unknown as IncomingMessage
    let data = '', next = false
    const res = { statusCode: 0, getHeaderNames: () => [], setHeader() {}, end(value: string) { data = value } } as unknown as ServerResponse
    await createMrHistoryMiddleware(documents)(req, res, () => { next = true })
    return { status: res.statusCode, content: data && JSON.parse(data).content, next }
  }
  return { documents, folder, path, send }
}

test('ケンのMRは初回の保存でだけ作成し、別のサーバーでも同じファイルを復元する', async t => {
  const { documents, path, send } = await fixture(t)
  assert.deepEqual(await send(read), { status: 200, content: null, next: false })
  assert.deepEqual(await readdir(documents), [])
  assert.equal((await send(save(null, first))).status, 200)
  assert.equal((await send(read)).content, first)
  assert.equal((await send(save(first, second))).content, second)
  assert.equal(await readFile(path, 'utf8'), second)
  assert.equal((await send(save(first, first))).status, 409)
  assert.equal((await send(save(null, first))).status, 409)
  assert.equal((await send(read)).content, second)
})

test('同時に同じ版を更新すると一方だけを保存し、外部での整形後も古い内容を拒否する', async t => {
  const { path, folder, send } = await fixture(t)
  await send(save(null, first))
  const other = formatMrFile([1500, 1509, 1516])
  const results = await Promise.all([send(save(first, second)), send(save(first, other))])
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409])
  const saved = results.find(r => r.status === 200)!.content
  assert.equal(await readFile(path, 'utf8'), saved)
  assert.deepEqual(await readdir(folder), ['ken.json'])
  await writeFile(path, saved.trim())
  assert.equal((await send(save(saved, first))).status, 409)
  assert.equal(await readFile(path, 'utf8'), saved.trim())
})

test('不正な記録、読めないファイル、上限超過を新規記録扱いせず原本を保持する', async t => {
  const { path, documents, folder, send } = await fixture(t)
  assert.equal((await send(save(null, '{}'))).status, 422)
  assert.deepEqual(await readdir(documents), [])
  await mkdir(folder, { recursive: true })
  for (const text of ['{', first.replace('ken', 'ryu'), first.padEnd(MR_FILE_MAX_BYTES + 1)]) {
    await writeFile(path, text)
    assert.equal((await send(read)).status, 422)
    assert.equal((await send(save(null, first))).status, 422)
    assert.equal(await readFile(path, 'utf8'), text)
  }
  await writeFile(path, first)
  await link(path, join(documents, 'other.json'))
  assert.equal((await send(read)).status, 422)
  assert.equal((await send(save(first, second))).status, 422)
  assert.equal(await readFile(path, 'utf8'), first)
})

test('MRのローカルAPIは同一オリジンの専用リクエストのみ受け付け、保存先の指定を許さない', async t => {
  const { documents, send } = await fixture(t)
  const data = save(null, first)
  for (const headers of [
    { origin: '' }, { origin: 'http://127.0.0.1:5173' }, { host: 'localhost:5173', origin: 'http://localhost:5173' },
    { host: 'example.org:5179', origin: 'http://example.org:5179' }, { 'x-od-lab-mr': '' }, { 'sec-fetch-site': 'cross-site' },
  ]) assert.equal((await send(data, headers)).status, 403)
  assert.equal((await send(read, {}, '192.0.2.1')).status, 403)
  assert.equal((await send(data, { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await send(data, { 'content-length': '99999999' })).status, 413)
  assert.equal((await send({ ...data, path: '../other.json' })).status, 400)
  assert.equal((await send({ action: 'save', content: first })).status, 400)
  assert.equal((await send({ action: 'read', name: 'other.json' })).status, 400)
  assert.equal((await send(read, {}, undefined, '/sf6/another')).next, true)
  assert.deepEqual(await readdir(documents), [])
})
