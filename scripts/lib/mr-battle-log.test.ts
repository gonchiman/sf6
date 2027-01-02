import assert from 'node:assert/strict'
import test from 'node:test'
import { battleGaps, battleRatings, mergeBattleLogs, parseBattleList, parseBattleLog, type BattleLog, type BattleMatch } from './mr-battle-log.ts'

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

test('対象違い・日時が曖昧な別の一覧・重複部分の欠落や矛盾では結合を中止する', () => {
  const original = log(a, b, c)
  assert.throws(() => mergeBattleLogs(original, { ...original, playerId: '1234567891',
    source: original.source.replace('1234567890', '1234567891') }), /記録対象/)
  assert.throws(() => mergeBattleLogs(log(a), log(b)), /共通/)
  assert.throws(() => mergeBattleLogs(log(d), original), /共通/)
  assert.throws(() => mergeBattleLogs(original, log(bout('18', 1480, 1490), bout('21', 1490, 1499))), /共通/)
  assert.throws(() => mergeBattleLogs(original, log(b, d)), /重複/)
  assert.throws(() => mergeBattleLogs(original, log(a, { ...b, mrAfter: 1502 })), /重複/)
  assert.throws(() => mergeBattleLogs(original, log({ ...b, player: { ...b.player, control: 'modern' } }, c)), /重複/)
  assert.throws(() => parseBattleLog(log(a, { ...a, mrAfter: 1507 })), /重複/)
  assert.deepEqual(battleRatings(original), [1500, 1508, 1501, 1501])
})

test('後日の独立した履歴は前後のMRが同じでも区切り、前後の試合を水増ししない', () => {
  const saved = log(a, b), next = log(d)
  const merged = mergeBattleLogs(saved, next)
  assert.deepEqual(merged, { ...log(a, b, { ...d, gapBefore: true }), schemaVersion: 2 })
  assert.deepEqual(battleRatings(merged), [1500, 1508, 1501, 1510])
  assert.deepEqual(battleGaps(merged), [{ match: 3, before: 1501 }])
  assert.deepEqual(mergeBattleLogs(merged, merged), merged)
  assert.deepEqual(mergeBattleLogs(merged, next), merged)
  assert.deepEqual(mergeBattleLogs(merged, saved), merged)
  assert.deepEqual(mergeBattleLogs(next, merged), merged)
  assert.deepEqual(mergeBattleLogs(saved, merged), merged)
  assert.equal(d.gapBefore, undefined)
})

test('直近100戦を再取得した場合、99戦後は重複を除き、100戦・120戦後は取得できた100戦だけを追加する', () => {
  const all = Array.from({ length: 220 }, (_, i) => ({
    ...bout('00', 1500 + i, 1501 + i),
    playedAt: new Date(Date.UTC(2024, 0, 1, 0, i * 3)).toISOString().slice(0, 16) + '+09:00',
  }))
  const previous = log(...all.slice(0, 100))
  for (const offset of [99, 100, 120]) {
    const next = log(...all.slice(offset, offset + 100))
    const merged = mergeBattleLogs(previous, next)
    assert.equal(merged.matches.length, offset === 99 ? 199 : 200)
    assert.deepEqual(battleGaps(merged), offset === 99 ? [] : [{ match: 101, before: 1500 + offset }])
    assert.deepEqual(mergeBattleLogs(merged, next), merged)
    const complete = log(...all.slice(0, offset + 100))
    assert.deepEqual(mergeBattleLogs(merged, complete), complete)
  }
})

test('複数の欠測と再開時の試合前MRを保ち、再取得分と新規の連続した試合を照合する', () => {
  const e = bout('23', 1769, 1765), f = bout('24', 1765, 1777)
  const latest = { ...e, replayViews: 7, observedAt: '2024-03-02T01:02:03.000Z' }
  const merged = mergeBattleLogs(mergeBattleLogs(log(a), log(c, d)), log(e))
  const updated = mergeBattleLogs(merged, log(latest, f))
  assert.deepEqual(battleRatings(updated), [1500, 1508, 1501, 1510, 1765, 1777])
  assert.deepEqual(battleGaps(updated), [{ match: 2, before: 1501 }, { match: 4, before: 1769 }])
  assert.deepEqual(updated.matches[3], { ...latest, gapBefore: true })
  assert.deepEqual(mergeBattleLogs(updated, log(e, f)), updated)
  assert.deepEqual(parseBattleLog(JSON.parse(JSON.stringify(updated))), updated)
  assert.throws(() => mergeBattleLogs(updated, log({ ...e, mrAfter: 1766 })), /重複/)
})

test('欠測の両側を含む連続した一覧のみ、試合の補完と区切りの解除ができる', () => {
  const old = mergeBattleLogs(log(a, b), log(d))
  assert.deepEqual(mergeBattleLogs(old, log(b, c, d)), log(a, b, c, d))
  assert.deepEqual(mergeBattleLogs(log(a, b, c, d), old), log(a, b, c, d))
  assert.deepEqual(mergeBattleLogs(old, log(b, d)), log(a, b, d))
  assert.throws(() => mergeBattleLogs(old, log(b, c)), /重複/)
  assert.throws(() => mergeBattleLogs(old, log(c, d)), /重複/)
  assert.throws(() => mergeBattleLogs(old, log(b, c, { ...d, side: 'left' })), /重複/)
})

test('欠測情報は新版の正しい境界にだけ許可する', () => {
  const gap = { ...c, gapBefore: true } as const
  const segmented = { ...log(a, gap), schemaVersion: 2 } as const
  assert.deepEqual(parseBattleLog(segmented), segmented)
  assert.deepEqual(parseBattleLog({ ...segmented, matches: [a, gap, c] }), segmented)
  assert.throws(() => parseBattleLog(log(a, gap)))
  assert.throws(() => parseBattleLog({ ...segmented, matches: [a, b] }))
  assert.throws(() => parseBattleLog({ ...segmented, matches: [a, gap, { ...d, player: { ...d.player, mr: 1502 } }] }))
  for (const matches of [[gap], [a, { ...b, gapBefore: true }], [d, gap], [a, gap, gap],
    [a, { ...gap, gapBefore: false }], [a, { ...gap, gapBefore: 1 }], [a, { ...gap, count: 1 }]]) {
    assert.throws(() => parseBattleLog({ ...segmented, matches }))
  }
})
