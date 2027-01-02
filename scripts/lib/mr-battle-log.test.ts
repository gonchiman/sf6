import assert from 'node:assert/strict'
import test from 'node:test'
import { battleRatings, mergeBattleLogs, parseBattleList, parseBattleLog, type BattleLog, type BattleMatch } from './mr-battle-log.ts'

function bout(minute: string, before: number, after: number): BattleMatch {
  return {
    playedAt: `2024-02-29T09:${minute}+09:00`, observedAt: '2024-03-01T00:00:00.000Z',
    mode: 'ranked', result: after === before ? 'draw' : after > before ? 'win' : 'loss', side: 'right',
    player: { name: 'テスト', character: 'リュウ', control: 'classic', rank: 'MASTER', platform: 'Steam', mr: before },
    opponent: { name: '相手', character: 'JP', control: 'modern', rank: 'MASTER', platform: 'CrossPlatform', mr: 1500 },
    mrAfter: after, replayViews: 0,
  }
}

const a = bout('15', 1500, 1508), b = bout('15', 1508, 1501), c = bout('19', 1501, 1501), d = bout('22', 1501, 1510)
const tsv = [
  'ranked\t1234567890\tryu\t2024-03-01T00:00:00.000Z\t1501',
  '2024/02/29 09:16\tR\tLOSE\t2\t相手\tJP\tM\tMASTER\tCrossPlatform\t1500\tテスト\tリュウ\tC\tMASTER\tSteam\t1508',
  '2024/02/29 09:15\tL\tWIN\t0\tテスト\tリュウ\tC\tMASTER\tSteam\t1500\t相手\tJP\tM\tMASTER\tCrossPlatform\t1500',
].join('\r\n')

test('一覧のTSVを左右と新旧を区別して読み、次戦の開始MRと最新MRで試合後のMRを補う', () => {
  const input = parseBattleList('\uFEFF' + tsv + '\r\n')
  assert.deepEqual(input, log({ ...a, side: 'left' }, { ...bout('16', 1508, 1501), replayViews: 2 }))
  assert.deepEqual(battleRatings(input), [1500, 1508, 1501])
})

test('一覧の必須項目の欠落や表示位置・時刻・最終MRの矛盾があれば取り込まない', () => {
  for (const invalid of [
    tsv.split('\r\n')[0], tsv.replace('ranked', 'casual'), tsv.replace('1501', '1509'),
    tsv.replace('09:16', '09:14'), tsv.replace('\tR\t', '\tL\t'), tsv.replace('LOSE', 'DRAW'),
    tsv.replace('LOSE\t2', 'LOSE\t-1'), tsv.replace('JP\tM', 'JP\t?'), tsv.replace('CrossPlatform\t', ''),
    tsv.replace('MASTER', ''), tsv.replace('相手', ''), tsv.replace('1508', '1508.0'),
  ]) assert.throws(() => parseBattleList(invalid))
})

function log(...matches: BattleMatch[]): BattleLog {
  return {
    schemaVersion: 1, playerId: '1234567890', character: 'ryu',
    source: 'https://www.streetfighter.com/6/buckler/ja-jp/profile/1234567890/battlelog/rank', matches,
  }
}

test('同じ分の別試合と引き分け、改名を保持し、初戦の開始MRと各試合後のMRを復元する', () => {
  const input = log(a, b, c, { ...d, side: 'left', player: { ...d.player, name: '別名' } })
  assert.deepEqual(parseBattleLog(JSON.parse(JSON.stringify(input))), input)
  assert.deepEqual(battleRatings(input), [1500, 1508, 1501, 1501, 1510])
  assert.deepEqual(mergeBattleLogs(undefined, input), input)
})

test('対象・出典・必須項目・日時・操作・MR・勝敗を厳密に確認する', () => {
  const raw = log(a)
  for (const input of [
    null, {}, log(), { ...raw, schemaVersion: 2 }, { ...raw, extra: true }, { ...raw, playerId: 1234567890 },
    { ...raw, character: 'ken' }, { ...raw, playerId: '1234567891' }, { ...raw, source: raw.source + '?' },
  ]) assert.throws(() => parseBattleLog(input))

  for (const update of [
    { playedAt: '2024-02-30T09:00+09:00' }, { playedAt: '2024-02-29T24:00+09:00' },
    { playedAt: '2024-02-29T00:00Z' }, { observedAt: '2024-02-29T00:14:59.999Z' },
    { observedAt: '2024-02-30T00:01:00.000Z' }, { observedAt: '2024-03-01T00:00:00Z' },
    { side: '1P' }, { mode: 'casual' }, { replayViews: -1 }, { replayViews: 0.1 }, { replayViews: Number.MAX_SAFE_INTEGER + 1 },
    { mrAfter: 99999 }, { mrAfter: null }, { mrAfter: 1499 }, { result: 'draw' }, { result: 'loss' }, { extra: 1 },
    { player: { ...a.player, control: 'other' } }, { player: { ...a.player, mr: -1 } },
    ...[{ rank: '  ' }, { name: 'a'.repeat(129) }, { character: '' }, { platform: undefined },
      { mr: '1500' }, { mr: 1500.5 }, { extra: true }].map(patch => ({ opponent: { ...a.opponent, ...patch } })),
  ]) assert.throws(() => parseBattleLog({ ...raw, matches: [{ ...a, ...update }] }))
  assert.throws(() => parseBattleLog(log(a, c)))
  assert.throws(() => parseBattleLog(log(a, { ...b, playedAt: '2024-02-29T09:14+09:00' })))
})

test('再取得で変動する表示名や再生回数を更新し、過去の試合は失わず再取込しても増えない', () => {
  const latest = { ...b, observedAt: '2024-03-02T12:00:00.001Z', replayViews: 5,
    player: { ...b.player, name: '変更済み' }, opponent: { ...b.opponent, platform: 'Steam' } }
  const stored = log(a, b)
  const overlap = log(latest, c, d)
  const merged = mergeBattleLogs(stored, overlap)
  assert.deepEqual(merged, log(a, latest, c, d))
  assert.deepEqual(mergeBattleLogs(merged, overlap), merged)
  assert.deepEqual(mergeBattleLogs(merged, stored), merged)
  assert.deepEqual(mergeBattleLogs(overlap, stored), merged)
  assert.deepEqual(mergeBattleLogs(log(b, c), merged), merged)
  assert.deepEqual(parseBattleLog(log(a, b, latest, c, d)), merged)
  assert.deepEqual(stored.matches, [a, b])
})

test('対象違い・共通試合なし・重複部分の欠落や矛盾では結合を中止する', () => {
  const original = log(a, b, c)
  assert.throws(() => mergeBattleLogs(original, { ...original, playerId: '1234567891',
    source: original.source.replace('1234567890', '1234567891') }), /記録対象/)
  assert.throws(() => mergeBattleLogs(original, log(d)), /共通/)
  assert.throws(() => mergeBattleLogs(original, log(b, d)), /重複/)
  assert.throws(() => mergeBattleLogs(original, log(a, { ...b, mrAfter: 1502 })), /重複/)
  assert.throws(() => mergeBattleLogs(original, log({ ...b, player: { ...b.player, control: 'modern' } }, c)), /重複/)
  assert.throws(() => parseBattleLog(log(a, { ...a, mrAfter: 1507 })), /重複/)
  assert.deepEqual(battleRatings(original), [1500, 1508, 1501, 1501])
})
