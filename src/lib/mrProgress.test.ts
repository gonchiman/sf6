import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  editMatchRange, mrBattleCells, mrBattlePeriod, mrMatchCells, mrMatchPage, parseMrHistory, recentMatchCounts, resolveMatchRange,
  formatMrInput, parseMrInput, sampleMrHistory, savedMrHistory, selectMrSeries,
} from './mrProgress.ts'
import type { MrStore } from './mrHistoryFile.ts'
import type { BattleMatch } from './mrBattleLog.ts'

const target = { playerId: '1234567890', character: 'ryu' } as const
const matches: BattleMatch[] = Array.from({ length: 14 }, (_, i) => ({
  playedAt: '2026-12-31T20:' + (10 + i) + '+09:00', observedAt: '2027-01-01T03:00:00.000Z',
  mode: 'ranked', result: i % 2 ? 'loss' : 'win', side: 'right', replayViews: i,
  player: { name: '記録対象', character: 'リュウ', control: 'classic', rank: 'MASTER', platform: 'Steam', mr: 1500 + 8 * (i % 2) },
  opponent: { name: '相手', character: 'ケン', control: 'modern', rank: 'MASTER', platform: 'CrossPlatform', mr: 1400 + i },
  mrAfter: i % 2 ? 1500 : 1508,
}))
const record = [1500, ...matches.map(b => b.mrAfter)]
const stored: MrStore = {
  label: '読み取り用', read: async () => null, save: async () => assert.fail(),
  readBattles: async () => JSON.stringify({
    schemaVersion: 1, ...target, matches,
    source: 'https://www.streetfighter.com/6/buckler/ja-jp/profile/1234567890/battlelog/rank',
  }),
}

test('同じMRが繰り返されても、範囲とページを変えた試合に元の対戦日時・相手を対応させる', async () => {
  const history = await savedMrHistory(record, stored, target)
  const series = selectMrSeries(history, { first: 3, last: 13 })
  assert.equal(mrBattlePeriod([matches[0], { ...matches[1], playedAt: '2027-01-01T00:10+09:00' }]),
    '2026/12/31〜2027/01/01（日本時間）')
  const first = mrMatchPage(series, 1).rows
  const last = mrMatchPage(series).rows
  assert.equal(first.length, 1)
  assert.deepEqual([...first, ...last].map(r => r.battle), matches.slice(2, 13))
  assert.deepEqual(mrBattleCells(last[0]), ['4戦目', '12/31 20:13', '負', 'ケン', 'モダン', '1,403', '1,508', '1,500', '−8'])
  assert.equal(mrMatchPage(selectMrSeries(history, 10)).rows[0].battle?.opponent.mr, 1404)
})

test('手動追記は対戦情報を補わず、別の対象・不整合・ファイル破損時にもMRを表示する', async () => {
  const extended = await savedMrHistory([...record, 1510], stored, target)
  const rows = mrMatchPage(selectMrSeries(extended, 'all')).rows
  assert.deepEqual(rows.at(-2)?.battle, matches.at(-1))
  assert.deepEqual(mrBattleCells(rows.at(-1)!), ['15戦目', '未取得', '—', '—', '—', '—', '1,500', '1,510', '+10'])
  for (const values of [record.slice(0, -1), record.map((v, i) => i === 4 ? 1444 : v)]) {
    const result = await savedMrHistory(values, stored, target)
    assert.equal(result.battles, undefined)
    assert.match(result.battleError!, /一致しない/)
    assert.equal(result.values, values)
  }
  for (const result of [
    await savedMrHistory(record, stored, { ...target, playerId: '1234567891' }),
    await savedMrHistory(record, { ...stored, readBattles: async () => '{' }, target),
    await savedMrHistory(record, { ...stored, readBattles: async () => { throw new Error('IO') } }, target),
  ]) {
    assert.match(result.battleError!, /読み込めなかった/)
    assert.equal(result.values, record)
    assert.equal(result.battles, undefined)
  }
  const plain = { values: record, isSample: false }
  assert.deepEqual(await savedMrHistory(record, { ...stored, readBattles: async () => null }, target), plain)
  assert.deepEqual(await savedMrHistory(record, stored), plain)
})

test('欠測後の試合は実際の開始値から増減を計算し、ページ境界や範囲指定でも同じ位置に区切りを出す', async () => {
  const gaps = [{ match: 5, before: 1410 }, { match: 10, before: 1508 }]
  const source = JSON.parse((await stored.readBattles!())!)
  source.schemaVersion = 2
  for (const { match, before } of gaps) {
    source.matches[match - 1].gapBefore = true
    source.matches[match - 1].player.mr = before
  }
  const store = { ...stored, readBattles: async () => JSON.stringify(source) }
  const history = await savedMrHistory(record, store, target, gaps)
  assert.equal(history.battles?.length, 14)
  const series = selectMrSeries(history, 'all')
  assert.equal(series.hasGaps, true)
  assert.deepEqual(series.gaps, gaps)
  assert.deepEqual(mrMatchPage(series, 1).rows.map(r => r.match), [1, 2, 3, 4])
  const { rows } = mrMatchPage(series)
  assert.equal(rows.length, 10)
  assert.deepEqual(rows.filter(r => r.gapBefore).map(r => r.match), [5, 10])
  assert.equal(rows[0].before, 1410)
  assert.equal(rows[0].change, 98)
  assert.equal(rows[5].change, -8)
  const recent = selectMrSeries(history, 10)
  assert.equal(recent.values[0], 1410)
  assert.deepEqual(mrMatchPage(recent).rows, rows)
  assert.equal(history.values[4], 1500)
  const single = selectMrSeries(history, { first: 5, last: 5 })
  assert.deepEqual(single.values, [1410, 1508])
  assert.deepEqual(single.gaps, [gaps[0]])
  const inside = selectMrSeries(history, { first: 6, last: 9 })
  assert.equal(inside.hasGaps, true)
  assert.deepEqual(inside.gaps, [])
  assert.equal(inside.values[0], 1508)
  for (const readBattles of [async () => null, async () => '{', stored.readBattles]) {
    const fallback = await savedMrHistory(record, { ...store, readBattles }, target, gaps)
    assert.equal(fallback.battles, undefined)
    assert.deepEqual(fallback.gaps, gaps)
    assert.equal(mrMatchPage(selectMrSeries(fallback, 'all')).rows[0].change, 98)
  }
  const bad = await savedMrHistory(record, store, target, gaps.slice(0, 1))
  assert.match(bad.battleError!, /一致しない/)
})

test('全試合の編集、通常の追記と欠測後の追記で各区間の開始値を失わない', () => {
  const first = { values: [1500, 1508], isSample: false }
  const restart = parseMrInput('1480 1488 1496', first, true)
  assert.deepEqual(restart, { values: [1500, 1508, 1488, 1496], gaps: [{ match: 2, before: 1480 }] })
  const appended = parseMrInput('1501', { ...restart, isSample: false })
  const next = parseMrInput('１５０１ 1508', { ...appended, isSample: false }, true)
  assert.deepEqual(next.gaps, [{ match: 2, before: 1480 }, { match: 5, before: 1501 }])
  assert.equal(formatMrInput(next), '1500 1508\n欠測\n1480 1488 1496 1501\n欠測\n1501 1508')
  assert.deepEqual(parseMrInput(formatMrInput(next)), next)
  assert.throws(() => parseMrInput('1500', first, true))
  assert.throws(() => parseMrInput('1500 1508 欠測 1499'))
  assert.throws(() => parseMrInput('1500 1508 欠測 欠測 1400 1408'))
})

test('すべての表示範囲が同じ1,000戦の開始値と各試合後のMRを使う', () => {
  const all = selectMrSeries(sampleMrHistory, 'all')
  assert.equal(all.firstMatch, 1)
  assert.equal(all.isSample, true)
  assert.equal(all.values.length, 1001)
  assert.equal(all.values[0], 1500)
  assert.equal(all.values.at(-1), 1728)
  for (const n of recentMatchCounts) {
    const recent = selectMrSeries(sampleMrHistory, n)
    assert.equal(recent.firstMatch, 1001 - n)
    assert.deepEqual(recent.values, all.values.slice(-n - 1))
    assert.deepEqual(selectMrSeries(sampleMrHistory, resolveMatchRange(n, 1000)), recent)
  }
})

test('開始・終了の境界で相手側を調整し、範囲外や空欄を処理できる', () => {
  const range = { first: 6, last: 9 }
  assert.deepEqual(editMatchRange(range, 'first', 12, 10), { first: 10, last: 10 })
  assert.deepEqual(editMatchRange(range, 'last', 3, 10), { first: 3, last: 3 })
  assert.deepEqual(editMatchRange(range, 'first', -1, 10), { first: 1, last: 9 })
  assert.deepEqual(editMatchRange(range, 'last', NaN, 10), range)
  assert.deepEqual(editMatchRange(range, 'last', 7.5, 10), range)
})

test('入力データは架空の履歴と分離し、1試合でも直前のMRを残す', () => {
  const history = { values: parseMrHistory(' １５００  1,508\n1501\t1501 '), isSample: false }
  assert.deepEqual(selectMrSeries(history, { first: 2, last: 2 }),
    { firstMatch: 2, values: [1508, 1501], unit: 'MR', isSample: false })
  assert.deepEqual(selectMrSeries(history, 500).values, [1500, 1508, 1501, 1501])
  assert.deepEqual(selectMrSeries(history, { first: 3, last: 3 }).values, [1501, 1501])
  for (const invalid of ['', '1500', 'x 1501', '1500 1.2', '1500 -2', '1500 1,52', '1500 1e3']) {
    assert.throws(() => parseMrHistory(invalid))
  }
})

test('選択した11戦のうち先頭1戦だけが最初のページに残り、次の10戦も通算番号で表示する', () => {
  const series = selectMrSeries(sampleMrHistory, { first: 635, last: 645 })
  const [before, after] = sampleMrHistory.values.slice(634, 636)
  assert.deepEqual(mrMatchPage(series, 0), {
    page: 1, pages: 2, rows: [{ match: 635, before, after, change: after - before }],
  })
  const last = mrMatchPage(series, 3)
  assert.equal(last.page, 2)
  assert.deepEqual(last.rows.map(row => row.match), [636, 637, 638, 639, 640, 641, 642, 643, 644, 645])
  assert.equal(last.rows[0].before, after)
})

test('全ページを連結すると抜けや重複がなく、増減の合計はグラフの終点と起点の差に一致する', () => {
  for (const range of ['all', 10, { first: 640, last: 745 }] as const) {
    const series = selectMrSeries(sampleMrHistory, range)
    const { values, firstMatch } = series
    const { pages } = mrMatchPage(series, 1)
    assert.equal(pages, Math.ceil((values.length - 1) / 10))
    const rows = Array.from({ length: pages }, (_, i) => mrMatchPage(series, i + 1).rows).flat()
    assert.deepEqual(rows, values.slice(1).map((after, i) => ({
      match: firstMatch + i, before: values[i], after, change: after - values[i],
    })))
    assert.equal(rows.reduce((sum, row) => sum + row.change, 0), values.at(-1)! - values[0])
  }
})

test('1戦だけの表でも増減なしを0とし、増減の符号と通算番号の桁区切りを保つ', () => {
  const history = { values: [1500, 1508, 1508], isSample: false }
  const page = mrMatchPage(selectMrSeries(history, { first: 2, last: 2 }), 1)
  assert.equal(page.pages, 1)
  assert.deepEqual(page.rows.map(mrMatchCells), [['2戦目', '1,508', '1,508', '0']])
  assert.deepEqual(mrMatchCells({ match: 1, before: 1500, after: 1508, change: 8 }), ['1戦目', '1,500', '1,508', '+8'])
  assert.deepEqual(mrMatchCells({ match: 1000, before: 1734, after: 1728, change: -6 }), ['1,000戦目', '1,734', '1,728', '−6'])
})
