import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chartTextWidth } from './chartTextWidth.ts'
import { matchNumber } from './mrProgress.ts'
import { mrProgressPlot } from './mrProgressAxis.ts'

test('直近の試合に絞っても通算試合数を維持し、開始時から最終戦までを結ぶ', () => {
  for (const count of [10, 100, 500, 1000]) {
    const values = Array.from({ length: count + 1 }, (_, i) => 1500 + i % 70)
    const firstMatch = 1001 - count
    for (const width of [254, 320, 640, 960]) {
      const plot = mrProgressPlot({ values, firstMatch }, width)
      assert.equal(plot.xTicks[0], 1000 - count)
      assert.equal(plot.xTicks.at(-1), 1000)
      assert.ok(plot.xTicks.length <= 11)
      assert.equal(plot.segments.length, 1)
      assert.equal(plot.markers.length, 0)
      const points = plot.segments[0].split(' ')
      assert.equal(points.length, count + 1)
      for (const [i, point] of points.entries()) {
        const [x, y] = point.split(',').map(Number)
        assert.ok(Math.abs(x - plot.x(1000 - count + i)) < .01)
        assert.ok(Math.abs(y - plot.y(values[i])) < .01)
      }
    }
  }
})

test('欠測の両側でMRが同じ場合も線を切り、再開時のMRを縦軸に含める', () => {
  const series = {
    firstMatch: 91, values: [1500, 1508, 1516, 1890, 1881],
    gaps: [{ match: 92, before: 1508 }, { match: 93, before: 1900 }],
  }
  for (const [width, exporting] of [[254, false], [960, false], [960, true]] as const) {
    const plot = mrProgressPlot(series, width, exporting)
    assert.deepEqual(plot.markers.map(marker => marker.match), [92, 93])
    assert.deepEqual([plot.xTicks[0], plot.xTicks.at(-1)], [90, 94])
    assert.ok(plot.yTicks.at(-1)! >= 1900)
    assert.equal(plot.segments.length, 3)
    const ratings = [[1500, 1508], [1508, 1516], [1900, 1890, 1881]]
    let lastX = -Infinity
    for (const [i, segment] of plot.segments.entries()) {
      const points = segment.split(' ').map(p => p.split(',').map(Number))
      assert.equal(points.length, ratings[i].length)
      if (i) {
        const marker = plot.markers[i - 1]
        assert.ok(lastX < marker.x && marker.x < points[0][0])
      }
      for (const [j, [x, y]] of points.entries()) {
        assert.ok(x > lastX)
        assert.ok(Math.abs(y - plot.y(ratings[i][j])) < .01)
        lastX = x
      }
    }
  }
})

test('欠測直後の1戦だけでも開始値と終値を結び、空の区間を作らない', () => {
  const plot = mrProgressPlot({ firstMatch: 101, values: [1550, 1542], gaps: [{ match: 101, before: 1550 }] }, 290)
  assert.deepEqual(plot.xTicks, [100, 101])
  assert.equal(plot.markers.length, 1)
  assert.ok(plot.markers[0].x < plot.x(100))
  assert.deepEqual(plot.segments, [`${plot.x(100).toFixed(2)},${plot.y(1550).toFixed(2)} ${plot.x(101).toFixed(2)},${plot.y(1542).toFixed(2)}`])
})

test('密集した欠測はラベルだけ間引き、全区間と全試合を残す', () => {
  const gaps = Array.from({ length: 50 }, (_, i) => ({ match: 90001 + 20 * i, before: 1500 }))
  const plot = mrProgressPlot({ firstMatch: 90001, values: Array(1001).fill(1500), gaps }, 254)
  assert.equal(plot.markers.length, 50)
  assert.ok(plot.markers.some(m => m.label) && plot.markers.some(m => !m.label))
  assert.equal(plot.segments.length, 50)
  assert.ok(plot.segments.every(s => s.split(' ').length === 21))
  assert.equal(plot.xTicks.at(-1), 91000)
})

test('端数のある範囲も、長い目盛りが両端に重ならない', () => {
  for (const firstMatch of [2, 640, 99997]) {
    for (const width of [250, 320, 520, 960]) {
      const plot = mrProgressPlot({ firstMatch, values: Array(107).fill(1580) }, width)
      assert.equal(plot.xTicks[0], firstMatch - 1)
      assert.equal(plot.xTicks.at(-1), firstMatch + 105)
      let edge = 0
      for (const tick of plot.xTicks) {
        const half = chartTextWidth(matchNumber(tick)) / 2
        assert.ok(plot.x(tick) - half >= edge)
        edge = plot.x(tick) + half
      }
      assert.ok(edge <= width)
    }
  }
})

test('1試合、増減なし、0、LPの大きな差でも整数目盛りと有限な座標を保つ', () => {
  for (const values of [[1500, 1500], [0, 0], [1499, 1500], [24068, 24028], [0, 24800]]) {
    const plot = mrProgressPlot({ firstMatch: 31, values }, 280)
    assert.deepEqual(plot.xTicks, [30, 31])
    assert.equal(plot.height, 274)
    assert.equal(plot.x(30), plot.left)
    assert.equal(plot.x(31), plot.right)
    assert.ok(plot.yTicks.length >= 2 && plot.yTicks.length <= 10)
    assert.ok(plot.yTicks.every(v => Number.isInteger(v) && v >= 0))
    for (const v of values) assert.ok(plot.y(v) >= plot.top && plot.y(v) <= plot.bottom)
  }
})

test('出力用は同じ目盛り・同じ選択範囲を16:9で描画する', () => {
  const series = { firstMatch: 3, values: [1428, 1500, 1741] }
  const page = mrProgressPlot(series, 960)
  const png = mrProgressPlot(series, 960, true)
  assert.equal(page.height, 366)
  assert.equal(png.height, 540)
  assert.deepEqual(png.yTicks, [1400, 1450, 1500, 1550, 1600, 1650, 1700, 1750])
  assert.deepEqual(png.yTicks, page.yTicks)
  assert.deepEqual(png.xTicks, [2, 3, 4])
  assert.deepEqual(png.xTicks, page.xTicks)
})
