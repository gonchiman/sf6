import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  editMatchRange, parseMrHistory, recentMatchCounts, resolveMatchRange, sampleMrHistory, selectMrSeries,
} from './mrProgress.ts'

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
