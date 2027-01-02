import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import type { SteamPlayerCountAppId, SteamPlayerCountObservation } from '../types/steamPlayerCount.ts'
import { createSteamHomeController, initialSteamHome } from './steamHome.ts'
import { createSteamPlayerCountFeed } from './steamPlayerCountFeed.ts'
import { getSteamPlayerCountGame } from './steamPlayerCountGames.ts'

function observation(time: string, playerCount = 50): SteamPlayerCountObservation {
  const observedAt = new Date(time).toISOString()
  return { id: 'obs-' + Date.parse(observedAt), requestStartedAt: observedAt, observedAt, playerCount, runId: null, runAttempt: null }
}

function fixture() {
  const now = new Date('2027-01-02T14:59:00Z')
  const source = { rows: [] as SteamPlayerCountObservation[], unavailable: false, bundled: false }
  const appIds: SteamPlayerCountAppId[] = []
  const requests: string[] = []
  let result = initialSteamHome(now)
  const controller = createSteamHomeController(state => { result = state }, () => new Date(now), appId => {
    appIds.push(appId)
    return createSteamPlayerCountFeed({ appId, fetch: async input => {
      const url = String(input)
      requests.push(url)
      if (source.unavailable || (source.bundled && url.startsWith('https:'))) return new Response('', { status: 503 })
      const items = source.rows
      const dates = [...new Set(items.map(row => row.observedAt.slice(0, 10)))].reverse()
      const days = dates.map(date => {
        const observations = items.filter(item => item.observedAt.startsWith(date))
        const raw = JSON.stringify({ schemaVersion: 1, appId, date, observations })
        const descriptor = { date, path: 'days/' + date + '.json', sha256: createHash('sha256').update(raw).digest('hex'),
          observationCount: observations.length, firstObservedAt: observations[0].observedAt, lastObservedAt: observations.at(-1)!.observedAt }
        return { raw, descriptor }
      })
      if (url.endsWith('index.json')) return Response.json({ schemaVersion: 1, appId, sourceUrl: getSteamPlayerCountGame(appId).sourceUrl,
        generatedAt: '2027-01-03T00:00:00.000Z', days: days.map(day => day.descriptor) })
      return new Response(days.find(day => url.includes(day.descriptor.path))!.raw)
    } })
  })
  return { now, source, appIds, requests, controller, get state() { return result } }
}

test('home reads only SF6 and shows the latest count and rolling 24h slots without counting future or missing data', async () => {
  const view = fixture()
  assert.equal(view.state.item.status, 'loading')
  assert.equal(view.state.item.latest, null)
  assert.equal(view.state.item.game.key, 'sf6')
  const start = observation('2027-01-01T14:59Z')
  const firstInSlot = observation('2027-01-02T14:46Z', 35)
  const latest = observation('2027-01-02T14:59Z', 0)
  view.source.rows = [observation('2026-12-01T14:00Z'), observation('2027-01-01T14:58Z'), start,
    firstInSlot, latest, observation('2027-01-02T15:00Z')]
  await view.controller.refresh()
  assert.deepEqual(view.appIds, [1364780])
  assert.deepEqual(view.state.item.latest, latest)
  assert.deepEqual(view.state.item.observations, [start, firstInSlot])
  assert.deepEqual(view.requests.map(url => url.split('/public/')[1]?.split('?')[0]).sort(),
    ['days/2027-01-01.json', 'days/2027-01-02.json', 'index.json'])
})

test('old bundled SF6 data remains visible without moving the 24h chart window', async () => {
  const view = fixture()
  const old = observation('2026-11-02T18:01Z')
  view.source.rows = [old]
  view.source.bundled = true
  await view.controller.refresh()
  assert.equal(view.state.item.bundled, true)
  assert.deepEqual(view.state.item.latest, old)
  assert.deepEqual(view.state.item.observations, [])
})

test('failed initial load, no observation and a measured zero stay distinct', async () => {
  const view = fixture()
  view.source.unavailable = true
  await view.controller.refresh()
  assert.equal(view.state.item.status, 'error')
  assert.equal(view.state.item.latest, null)
  view.source.unavailable = false
  await view.controller.refresh()
  assert.equal(view.state.item.status, 'ready')
  assert.equal(view.state.item.latest, null)
  const zero = observation('2027-01-02T14:37Z', 0)
  view.source.rows = [zero]
  await view.controller.refresh()
  assert.deepEqual(view.state.item.latest, zero)
  assert.deepEqual(view.state.item.observations, [zero])
})

test('failed refresh across JST midnight preserves the verified card but removes expired points, then recovers', async () => {
  const view = fixture()
  const start = observation('2027-01-01T14:59Z'), latest = observation('2027-01-02T14:37Z')
  view.source.rows = [start, latest]
  await view.controller.refresh()
  view.now.setUTCMinutes(61)
  view.source.unavailable = true
  await view.controller.refresh()
  const sf6 = view.state.item
  assert.equal(sf6.status, 'ready')
  assert.equal(sf6.refreshError, true)
  assert.deepEqual(sf6.latest, latest)
  assert.deepEqual(sf6.observations, [latest])
  assert.deepEqual(view.state.now, view.now)
  view.source.unavailable = false
  view.source.rows = [start, latest, observation('2027-01-02T15:00Z', 70)]
  await view.controller.refresh()
  assert.equal(view.state.item.latest?.playerCount, 70)
  assert.equal(view.state.item.refreshError, false)
})

test('home rejects a changed verified observation or bundled rollback', async () => {
  const view = fixture()
  const first = observation('2027-01-02T14:07Z'), second = observation('2027-01-02T14:22Z')
  view.source.rows = [first]
  await view.controller.refresh()
  for (const bundled of [false, true]) {
    view.source.rows = bundled ? [first, second] : [{ ...first, playerCount: 999 }, second]
    view.source.bundled = bundled
    await view.controller.refresh()
    assert.equal(view.state.item.refreshError, true)
    assert.equal(view.state.item.bundled, false)
    assert.deepEqual(view.state.item.observations, [first])
  }
})

test('unmount ignores pending reads and stops refreshing', async () => {
  const view = fixture()
  const pending = view.controller.refresh()
  view.controller.dispose()
  await pending
  assert.equal(view.state.item.status, 'loading')
  const count = view.requests.length
  await view.controller.refresh()
  assert.equal(view.requests.length, count)
})
