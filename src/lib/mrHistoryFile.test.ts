import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatMrFile, MR_FILE_MAX_BYTES, MrStorageError, parseMrFile } from './mrHistoryFile.ts'
import { isMrLocalHost, localMrStore } from './mrLocalStore.ts'
import { mrMatchPage, parseMrHistory, selectMrSeries } from './mrProgress.ts'

test('ケンの記録は開始時と各試合後のMRを保ち、直近の試合だけを追記できる', () => {
  const initial = parseMrHistory('1,500 1508 1508')
  const raw = formatMrFile(initial)
  assert.deepEqual(JSON.parse(raw), { schemaVersion: 1, character: 'ken', values: [1500, 1508, 1508] })
  const { values: fromDisk, gaps } = parseMrFile('\uFEFF' + raw)
  assert.deepEqual(gaps, [])
  const values = parseMrHistory('１４９９', fromDisk)
  assert.deepEqual(fromDisk, initial)
  assert.deepEqual(parseMrFile(formatMrFile(values)).values, [1500, 1508, 1508, 1499])
  assert.deepEqual(parseMrHistory('1499\n1,506', values), [1500, 1508, 1508, 1499, 1499, 1506])
  assert.throws(() => parseMrHistory('  ', values))
  const series = selectMrSeries({ isSample: false, values }, 'all')
  assert.deepEqual(mrMatchPage(series).rows.map(row => row.change), [8, 0, -9])
})

test('破損・別キャラ・未対応の版・未知の情報があるファイルを有効な記録とみなさない', () => {
  const valid = JSON.parse(formatMrFile([0, 9999]))
  for (const data of [
    null, [], {}, { ...valid, schemaVersion: 2 }, { ...valid, character: 'ryu' }, { ...valid, isSample: true },
    ...[[], [1500], [1500, '1508'], [1500, null], [-1, 0], [0, 10000], [1.1, 2]].map(values => ({ ...valid, values })),
  ]) assert.throws(() => parseMrFile(JSON.stringify(data)), { code: 'invalid' })
  assert.throws(() => parseMrFile(''), MrStorageError)
  assert.throws(() => parseMrFile(' '.repeat(MR_FILE_MAX_BYTES) + JSON.stringify(valid)), MrStorageError)
  assert.throws(() => formatMrFile([1500, Number.NaN]), MrStorageError)
})

test('欠測のあるMR記録は開始値と位置を検証し、従来の記録を書き換えない', () => {
  const target = { character: 'ryu', playerId: '1234567890' } as const
  const values = [1500, 1508, 1493, 1500]
  const gaps = [{ match: 2, before: 1485 }, { match: 3, before: 1493 }]
  const raw = formatMrFile(values, target, gaps)
  const data = JSON.parse(raw)
  assert.equal(data.schemaVersion, 3)
  assert.deepEqual(parseMrFile(raw, target), { values, gaps })
  assert.throws(() => parseMrFile(raw), MrStorageError)
  assert.throws(() => parseMrFile(raw, { ...target, character: 'ken' }), MrStorageError)
  const legacy = formatMrFile(values, target)
  assert.equal(JSON.parse(legacy).schemaVersion, 2)
  assert.deepEqual(parseMrFile(legacy, target), { values, gaps: [] })
  const unassigned = formatMrFile(values, undefined, gaps)
  assert.deepEqual(parseMrFile(unassigned), { values, gaps })
  assert.throws(() => parseMrFile(unassigned, { ...target, character: 'ken' }), MrStorageError)
  assert.throws(() => parseMrFile(formatMrFile(values, { ...target, character: 'ken' }, gaps)), MrStorageError)
  for (const invalid of [null, [], [null], [gaps[1], gaps[0]], [gaps[0], gaps[0]],
    ...[0, 1, 4, 2.5, '2'].map(match => [{ match, before: 1500 }]),
    ...[-1, 10000, null, '1500', 0.2].map(before => [{ match: 2, before }]),
    [{ match: 2, before: 1500, unknown: true }]]) {
    assert.throws(() => parseMrFile(JSON.stringify({ ...data, gaps: invalid }), target), MrStorageError)
  }
})

test('ローカル保存はループバックだけで使用し、読み込み時の原文を添えて変更を送る', async t => {
  for (const host of ['127.0.0.1', 'localhost', '[::1]']) assert.equal(isMrLocalHost(host), true)
  for (const host of ['gonchiman.github.io', 'localhost.example.com', '192.168.0.2']) assert.equal(isMrLocalHost(host), false)
  const store = localMrStore('/sf6/')
  const expected = formatMrFile([1500, 1495])
  const content = formatMrFile([1500, 1495, 1502])
  let status = 200
  const bodies: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, '/sf6/__mr-history')
    assert.equal(options.method, 'POST')
    assert.equal(options.mode, 'same-origin')
    assert.equal(options.redirect, 'error')
    assert.equal(new Headers(options.headers).get('X-OD-Lab-MR'), '1')
    const body = JSON.parse(String(options.body))
    bodies.push(body)
    return Response.json({ content: body.action === 'read' ? expected : body.content }, { status })
  })
  const revision = await store.read()
  assert.equal(revision, expected)
  await store.save(revision, content)
  assert.deepEqual(bodies, [{ action: 'read' }, { action: 'save', content, expected }])
  status = 409
  await assert.rejects(store.save(revision, content), { code: 'conflict' })
  status = 422
  await assert.rejects(store.read(), { code: 'invalid' })
  status = 500
  await assert.rejects(store.read(), { code: 'storage' })
})
