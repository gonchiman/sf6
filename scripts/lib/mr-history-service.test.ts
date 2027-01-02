import assert from 'node:assert/strict'
import { link, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import test, { type TestContext } from 'node:test'
import { formatMrFile, MR_FILE_MAX_BYTES } from '../../src/lib/mrHistoryFile.ts'
import { localMrStore } from '../../src/lib/mrLocalStore.ts'
import { parseBattleList } from './mr-battle-log.ts'
import { createMrHistoryMiddleware } from './mr-history-service.ts'

const first = formatMrFile([1500, 1509])
const second = formatMrFile([1500, 1509, 1501])
const read = { action: 'read' }
const save = (expected: string | null, content: string) => ({ action: 'save', expected, content })
const ryu = { playerId: '1234567890', character: 'ryu' } as const

async function fixture(t: TestContext) {
  const documents = await mkdtemp(join(tmpdir(), 'od-lab-mr-'))
  t.after(() => rm(documents, { recursive: true, force: true }))
  const folder = join(documents, 'OD LAB', 'MR推移')
  const path = join(folder, 'ken.json')
  // A fresh middleware per request also exercises saves from separate servers.
  async function send(payload: unknown, headers: IncomingMessage['headers'] = {}, remote = '127.0.0.1', url = '/sf6/__mr-history') {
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

test('ローカル保存ではプレイヤーとキャラごとにファイルと更新の競合を分け、従来の記録を保つ', async t => {
  const { folder, send } = await fixture(t)
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    const { status, content } = await send(JSON.parse(String(options.body)), {}, undefined, url)
    return Response.json({ content }, { status })
  })
  const legacy = localMrStore('/sf6/')
  await legacy.save(null, first)
  const store = localMrStore('/sf6/', ryu)
  assert.match(store.label, /1234567890-ryu\.json$/)
  assert.equal(await store.read(), null)
  const initial = formatMrFile([1500, 1492], ryu)
  const updated = formatMrFile([1500, 1492, 1501], ryu)
  await store.save(null, initial)
  for (const target of [{ ...ryu, character: 'ken' }, { ...ryu, playerId: '9876543210' }] as const) {
    const other = localMrStore('/sf6/', target)
    assert.equal(await other.read(), null)
    const content = formatMrFile([1500, 1506], target)
    await other.save(null, content)
    assert.equal(await other.read(), content)
    await assert.rejects(store.save(initial, content), { code: 'invalid' })
  }
  await store.save(initial, updated)
  await assert.rejects(store.save(initial, initial), { code: 'conflict' })
  assert.equal(await localMrStore('/sf6/', ryu).read(), updated)
  const segmented = formatMrFile([1500, 1492, 1501, 1532], ryu, [{ match: 3, before: 1540 }])
  await store.save(updated, segmented)
  assert.equal(await localMrStore('/sf6/', ryu).read(), segmented)
  assert.equal(await legacy.read(), first)
  assert.deepEqual((await readdir(folder)).sort(), ['1234567890-ken.json', '1234567890-ryu.json', '9876543210-ryu.json', 'ken.json'])
})

test('対戦詳細は指定したIDとキャラのファイルだけを読み、MRの保存で詳細を変更しない', async t => {
  const { documents, folder, send } = await fixture(t)
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    const { status, content } = await send(JSON.parse(String(options.body)), {}, undefined, url)
    return Response.json({ content }, { status })
  })
  const store = localMrStore('/sf6/', ryu)
  const query = { action: 'readBattles', target: ryu }
  assert.equal(localMrStore('/sf6/').readBattles, undefined)
  assert.equal((await send({ action: 'readBattles' })).status, 400)
  assert.equal((await send({ ...query, path: 'other.json' })).status, 400)
  assert.equal((await send({ ...query, target: { ...ryu, character: '../ryu' } })).status, 400)
  assert.equal((await send(query, { 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal(await store.readBattles!(), null)
  assert.deepEqual(await readdir(documents), [])
  const detail = JSON.stringify(parseBattleList([
    'ranked\t1234567890\tryu\t2024-03-01T00:00:00.000Z\t1508',
    '2024/02/29 09:15\tL\tWIN\t0\tテスト\tリュウ\tC\tMASTER\tSteam\t1500\t相手\tJP\tM\tMASTER\tCrossPlatform\t1500',
  ].join('\n')))
  const file = join(folder, '1234567890-ryu.matches.json')
  await mkdir(folder, { recursive: true })
  await writeFile(file, detail)
  assert.equal(await store.readBattles!(), detail)
  assert.equal(await localMrStore('/sf6/', { ...ryu, character: 'ken' }).readBattles!(), null)
  await assert.rejects(store.save(null, detail), { code: 'invalid' })
  const original = formatMrFile([1500, 1508], ryu)
  await store.save(null, original)
  assert.equal(await readFile(file, 'utf8'), detail)
  for (const bad of [
    '{', original, detail.replaceAll('1234567890', '1234567891'), detail.replace('ryu', 'ken').replace('リュウ', 'ケン'),
    detail.replace('win', 'loss'),
  ]) {
    await writeFile(file, bad)
    await assert.rejects(store.readBattles!(), { code: 'invalid' })
    assert.equal(await store.read(), original)
  }
})

test('プレイヤー指定が不正な場合は既存の保存先に切り替えず、対象が異なるファイルの読み書きも拒否する', async t => {
  const { documents, folder, send } = await fixture(t)
  const content = formatMrFile([1500, 1492], ryu)
  for (const target of [
    null, false, 'ken', {}, { ...ryu, playerId: '../outside' }, { ...ryu, character: '../ken' },
    { ...ryu, path: 'ken.json' }, { ...ryu, playerId: 1234567890 },
  ]) {
    assert.equal((await send({ ...read, target })).status, 400)
    assert.equal((await send({ ...save(null, first), target })).status, 400)
  }
  assert.equal((await send({ ...read, target: ryu, path: 'ken.json' })).status, 400)
  assert.equal((await send({ ...save(null, first), target: ryu })).status, 422)
  assert.equal((await send(save(null, content))).status, 422)
  assert.deepEqual(await readdir(documents), [])
  await mkdir(folder, { recursive: true })
  const path = join(folder, '1234567890-ryu.json')
  await writeFile(path, first)
  assert.equal((await send({ ...read, target: ryu })).status, 422)
  assert.equal((await send({ ...save(first, content), target: ryu })).status, 422)
  assert.equal(await readFile(path, 'utf8'), first)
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
