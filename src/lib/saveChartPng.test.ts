import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chartPngFilename } from './saveChartPng.ts'

test('PNGの画像名は観測日時を保ち、禁止文字と予約名を避ける', () => {
  assert.equal(chartPngFilename('SF6_1/2_16:37.png'), 'SF6_1-2_16-37.png')
  assert.equal(chartPngFilename('LPT1.PNG'), '画像_LPT1.png')
  assert.equal(chartPngFilename('...'), 'グラフ.png')
})

test('長い画像名はUnicode文字を分断せず、出力幅と比率を残す', () => {
  const suffix = '_幅1920px_比率16x9.png'
  const part = '🎮'.repeat(100)
  assert.equal(chartPngFilename('SF6_' + part + '_グラフ' + suffix), 'SF6_ほか2項目' + suffix)
  const name = chartPngFilename(part + suffix)
  assert.ok(Buffer.byteLength(name) <= 240)
  assert.ok(name.endsWith(suffix))
  assert.equal(Buffer.from(name).toString(), name)
})
