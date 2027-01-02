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
      const points = plot.points.split(' ')
      assert.equal(points.length, count + 1)
      for (const [i, point] of points.entries()) {
        const [x, y] = point.split(',').map(Number)
        assert.ok(Math.abs(x - plot.x(1000 - count + i)) < .01)
        assert.ok(Math.abs(y - plot.y(values[i])) < .01)
      }
    }
  }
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
