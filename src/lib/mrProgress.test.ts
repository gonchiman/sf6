import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  editMatchRange, mrMatchCells, mrMatchPage, parseMrHistory, recentMatchCounts, resolveMatchRange,
  sampleMrHistory, selectMrSeries,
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
