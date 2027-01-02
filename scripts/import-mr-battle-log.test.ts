import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { formatMrFile, parseMrFile } from '../src/lib/mrHistoryFile.ts'
import { importMrBattleLog } from './import-mr-battle-log.ts'
import { parseBattleLog, type BattleMatch } from './lib/mr-battle-log.ts'

const target = { playerId: '1234567890', character: 'ryu' } as const
function bout(minute: number, before: number, after: number): BattleMatch {
  return {
    playedAt: `2024-02-29T09:${minute}+09:00`, observedAt: '2024-03-01T00:00:00.000Z',
    mode: 'ranked', result: after > before ? 'win' : 'loss', side: 'left', mrAfter: after, replayViews: 0,
    player: { name: 'テスト', character: 'リュウ', control: 'classic', rank: 'MASTER', platform: 'Steam', mr: before },
    opponent: { name: '相手', character: 'JP', control: 'modern', rank: 'MASTER', platform: 'CrossPlatform', mr: 1500 },
  }
}
const a = bout(15, 1500, 1508), b = bout(16, 1508, 1501), c = bout(20, 1501, 1510)
const log = (...matches: BattleMatch[]) => JSON.stringify({ ...target, schemaVersion: 1, matches,
  source: 'https://www.streetfighter.com/6/buckler/ja-jp/profile/1234567890/battlelog/rank' })

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'od-lab-battle-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const input = join(root, '履歴.json'), directory = join(root, 'MR推移')
  const mr = join(directory, '1234567890-ryu.json'), sidecar = join(directory, '1234567890-ryu.matches.json')
  const backups = join(directory, 'backups')
  await writeFile(input, log(a, b))
  const run = (...args: string[]) => importMrBattleLog(['--input', input, '--directory', directory, ...args])
  return { input, directory, mr, sidecar, backups, run, write: () => run('--write') }
}

test('TSVで保存した一覧にJSONで追記しても共通する試合は重複しない', async t => {
  const { directory, input, mr, sidecar, write } = await fixture(t)
  const list = input.replace(/\.json$/, '.tsv')
  await writeFile(list, [
    'ranked\t1234567890\tryu\t2024-03-01T00:00:00.000Z\t1508',
    '2024/02/29 09:15\tL\tWIN\t0\tテスト\tリュウ\tC\tMASTER\tSteam\t1500\t相手\tJP\tM\tMASTER\tCrossPlatform\t1500',
  ].join('\n'))
  const args = ['--input', list, '--directory', directory, '--write']
  assert.equal((await importMrBattleLog(args)).added, 1)
  assert.deepEqual(JSON.parse(await readFile(sidecar, 'utf8')), JSON.parse(log(a)))
  assert.equal((await importMrBattleLog(args)).written, false)
  assert.equal((await write()).added, 1)
  assert.equal(await readFile(mr, 'utf8'), formatMrFile([1500, 1508, 1501], target))
  assert.deepEqual(JSON.parse(await readFile(sidecar, 'utf8')), JSON.parse(log(a, b)))
})

test('確認だけではフォルダも作らず、保存時は対戦とMRを同期し再実行でも内容を変えない', async t => {
  const { input, directory, sidecar, mr, run, write, backups } = await fixture(t)
  await assert.rejects(importMrBattleLog(['--input', input, '--directory', 'relative']), /絶対パス/)
  assert.deepEqual(await run(), { matches: 2, added: 2, written: false, changed: true, mrChanged: true })
  await assert.rejects(stat(directory), { code: 'ENOENT' })
  assert.equal((await write()).written, true)
  const previous = await readFile(sidecar, 'utf8')
  assert.deepEqual(parseBattleLog(JSON.parse(previous)).matches, [a, b])
  assert.equal(await readFile(mr, 'utf8'), formatMrFile([1500, 1508, 1501], target))
  assert.equal((await write()).written, false)
  await assert.rejects(stat(backups), { code: 'ENOENT' })
  await writeFile(input, log(b, c))
  assert.equal((await write()).added, 1)
  assert.equal(await readFile(mr, 'utf8'), formatMrFile([1500, 1508, 1501, 1510], target))
  const backup = join(backups, (await readdir(backups))[0])
  assert.equal(await readFile(join(backup, '1234567890-ryu.matches.json'), 'utf8'), previous)
  assert.equal(await readFile(join(backup, '1234567890-ryu.json'), 'utf8'), formatMrFile([1500, 1508, 1501], target))
})

test('共通試合なしの再開は欠測を両ファイルに保存し、重複や手動変更から保護する', async t => {
  const { input, mr, sidecar, run, write, backups } = await fixture(t)
  await write()
  const original = await readFile(mr, 'utf8')
  const d = bout(30, 1400, 1408), e = bout(31, 1408, 1401)
  await writeFile(input, log(d))
  const preview = await run()
  assert.equal(preview.gapCount, 1)
  assert.equal(preview.written, false)
  assert.equal(await readFile(mr, 'utf8'), original)
  assert.equal((await write()).added, 1)
  assert.equal(await readFile(join(backups, (await readdir(backups))[0], '1234567890-ryu.json'), 'utf8'), original)
  const saved = JSON.parse(await readFile(sidecar, 'utf8'))
  assert.equal(saved.schemaVersion, 2)
  assert.deepEqual(parseBattleLog(saved).matches, [a, b, { ...d, gapBefore: true }])
  assert.equal((await write()).written, false)
  await writeFile(input, log(d, e))
  assert.equal((await write()).added, 1)
  const record = parseMrFile(await readFile(mr, 'utf8'), target)
  assert.deepEqual(record, { values: [1500, 1508, 1501, 1408, 1401], gaps: [{ match: 3, before: 1400 }] })
  const before = await readFile(sidecar, 'utf8')
  await writeFile(mr, formatMrFile(record.values, target))
  await assert.rejects(write(), /手動変更/)
  assert.equal(await readFile(sidecar, 'utf8'), before)
})

test('同じMRでも区切りを残し、前後の一致で連続性が確認できたら両ファイルから解除する', async t => {
  const { input, mr, sidecar, write } = await fixture(t)
  await write()
  await writeFile(input, log(c))
  await write()
  const saved = await readFile(mr, 'utf8')
  assert.deepEqual(parseMrFile(saved, target).gaps, [{ match: 3, before: 1501 }])
  await writeFile(input, log(b, c))
  const joined = await write()
  assert.equal(joined.added, 0)
  assert.equal(joined.mrChanged, true)
  assert.equal(await readFile(mr, 'utf8'), formatMrFile([1500, 1508, 1501, 1510], target))
  assert.deepEqual(JSON.parse(await readFile(sidecar, 'utf8')), JSON.parse(log(a, b, c)))
})

test('初回の既存MRが一致する場合も原文を退避し、表示項目だけの更新でMRを書き換えない', async t => {
  const { input, directory, mr, backups, write, sidecar } = await fixture(t)
  await mkdir(directory)
  const original = '\uFEFF' + formatMrFile([1500, 1508, 1501], target).replaceAll('\n', '\r\n')
  await writeFile(mr, original)
  const created = await stat(mr)
  assert.equal((await write()).mrChanged, false)
  const [folder] = await readdir(backups)
  assert.equal(await readFile(join(backups, folder, '1234567890-ryu.json'), 'utf8'), original)
  await writeFile(input, log({ ...b, observedAt: '2024-03-02T00:00:00.000Z', replayViews: 9 }))
  assert.deepEqual(await write(), { matches: 2, added: 0, written: true, changed: true, mrChanged: false })
  assert.equal((await readdir(backups)).length, 2)
  assert.equal(JSON.parse(await readFile(sidecar, 'utf8')).matches[1].replayViews, 9)
  assert.equal(await readFile(mr, 'utf8'), original)
  assert.equal((await stat(mr)).ino, created.ino)
  assert.equal((await stat(mr)).mtimeMs, created.mtimeMs)
})

test('初回は連続する全記録の一致を求め、以後の手動変更や削除を勝手に上書きしない', async t => {
  const { input, directory, sidecar, mr, write } = await fixture(t)
  await mkdir(directory)
  await writeFile(input, log(a, b, c))
  await writeFile(mr, formatMrFile([1500, 1501, 1510], target))
  await assert.rejects(write(), /連続/)
  await assert.rejects(stat(sidecar), { code: 'ENOENT' })
  await writeFile(mr, formatMrFile([1508, 1501], target))
  await write()
  const previous = await readFile(sidecar, 'utf8')
  const manual = formatMrFile([1508, 1501, 1510, 1518], target)
  await writeFile(mr, manual)
  await assert.rejects(write(), /手動変更/)
  assert.equal(await readFile(mr, 'utf8'), manual)
  await rm(mr)
  await assert.rejects(write(), /手動変更/)
  assert.equal(await readFile(sidecar, 'utf8'), previous)
})

test('不正なJSON・UTF-8と作業中の一時ファイルを検出したら保存しない', async t => {
  const { input, directory, sidecar, mr, write } = await fixture(t)
  await writeFile(input, '{入力内容は非表示')
  await assert.rejects(write(), { message: '対戦履歴のJSONを読み取れません。' })
  await writeFile(input, Buffer.from([0xff]))
  await assert.rejects(write(), /UTF-8/)
  await writeFile(input, log(a, b))
  await mkdir(directory)
  for (const file of [mr, sidecar]) {
    await writeFile(file + '.tmp', '別操作')
    await assert.rejects(write(), /一時ファイル/)
    assert.equal(await readFile(file + '.tmp', 'utf8'), '別操作')
    await rm(file + '.tmp')
  }
  assert.deepEqual(await readdir(directory), [])
})

test('退避先が使えない場合は元のファイルを保ち、自分の一時ファイルだけを片付ける', async t => {
  const { directory, mr, backups, write } = await fixture(t)
  await mkdir(directory)
  const before = formatMrFile([1500, 1508], target)
  await writeFile(mr, before)
  await writeFile(backups, '退避先と同名のファイル')
  await assert.rejects(write())
  assert.equal(await readFile(mr, 'utf8'), before)
  assert.equal(await readFile(backups, 'utf8'), '退避先と同名のファイル')
  assert.deepEqual((await readdir(directory)).sort(), ['1234567890-ryu.json', 'backups'])
})
