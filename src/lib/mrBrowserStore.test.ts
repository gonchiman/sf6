import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { authorizeMrFolder, browserFolderSupported, chooseMrFolder, restoreMrFolder } from './mrBrowserStore.ts'
import { formatMrFile, MR_FILE_MAX_BYTES } from './mrHistoryFile.ts'
import { parseBattleList } from '../../scripts/lib/mr-battle-log.ts'

const first = formatMrFile([1500, 1507])
const next = formatMrFile([1500, 1507, 1498])

// Model the picker, a single IndexedDB transaction and a staged file write entirely in memory.
function mockBrowser(t: TestContext, expectedName = 'ken.json') {
  const state = {
    content: null as string | null, prompts: 0, permission: 'granted', cancelled: false,
    creates: 0, aborts: 0, failClose: false, afterWrite: () => {},
  }
  const file = {
    getFile: async () => new Blob([state.content!]),
    async createWritable() {
      let staged = ''
      return {
        async write(value: string) { staged = value; state.afterWrite() },
        async abort() { state.aborts++ },
        async close() {
          if (state.failClose) throw new DOMException('unwritable', 'NotAllowedError')
          state.content = staged
        },
      }
    },
  }
  const root = {
    name: 'OD LAB',
    queryPermission: async () => state.permission,
    requestPermission: async () => { state.prompts++; return state.permission = 'granted' },
    async getDirectoryHandle(name: string, options?: { create?: boolean }) {
      assert.equal(name, 'MR推移')
      if (options?.create) state.creates++
      return {
        async removeEntry(name: string) {
          assert.equal(name, expectedName)
          state.content = null
        },
        async getFileHandle(filename: string, options?: { create?: boolean }) {
          assert.equal(filename, expectedName)
          if (state.content === null) {
            if (!options?.create) throw new DOMException('missing', 'NotFoundError')
            state.content = ''
          }
          return file
        },
      }
    },
  }
  const parent = {
    name: 'Documents',
    async getDirectoryHandle(name: string, options: { create: boolean }) {
      assert.equal(name, 'OD LAB')
      assert.ok(options.create)
      return root
    },
  }
  const settings = new Map<string, unknown>()
  const db = {
    close() {},
    transaction() {
      const transaction = {
        oncomplete() {},
        objectStore: () => ({
          get: (key: string) => ({ result: settings.get(key) }),
          put: (value: unknown, key: string) => { settings.set(key, value); return { result: key } },
        }),
      }
      queueMicrotask(() => transaction.oncomplete())
      return transaction
    },
  }
  const browser = {
    target: parent as typeof parent | typeof root,
    async showDirectoryPicker(options: { mode: string }) {
      assert.equal(options.mode, 'readwrite')
      if (state.cancelled) throw new DOMException('cancelled', 'AbortError')
      return this.target
    },
    indexedDB: { open() {
      const request = { result: db, onsuccess() {} }
      queueMicrotask(() => request.onsuccess())
      return request
    } },
  }
  Object.defineProperty(globalThis, 'window', { value: browser, configurable: true })
  t.after(() => Reflect.deleteProperty(globalThis, 'window'))
  return { state, browser, root, settings }
}

test('ID指定のリュウは専用ファイルを復元し、別IDや従来のケンを混ぜない', async t => {
  const target = { character: 'ryu', playerId: '1234567890' } as const
  const { state } = mockBrowser(t, '1234567890-ryu.json')
  const store = (await chooseMrFolder(target))!
  assert.equal(store.label, 'Documents / OD LAB / MR推移 / 1234567890-ryu.json')
  const record = formatMrFile([1500, 1492], target)
  await store.save(null, record)
  const restored = (await restoreMrFolder(target))!
  assert.equal(await restored.read(), record)
  await assert.rejects(restored.save(record, first), { code: 'invalid' })
  assert.equal(state.content, record)
  const gap = formatMrFile([1500, 1492, 1427], target, [{ match: 2, before: 1420 }])
  await restored.save(record, gap)
  assert.equal(await (await restoreMrFolder(target))!.read(), gap)
  state.content = formatMrFile([1500, 1508], { ...target, playerId: '1234567891' })
  await assert.rejects(restored.read(), { code: 'invalid' })
})

test('登録フォルダの対戦詳細は対象一致時だけ読み、未取得や権限切れでも新規作成しない', async t => {
  const target = { character: 'ryu', playerId: '1234567890' } as const
  const { state } = mockBrowser(t, '1234567890-ryu.matches.json')
  const store = (await chooseMrFolder(target))!
  assert.equal(await store.readBattles!(), null)
  const restored = (await restoreMrFolder(target))!
  assert.equal((await restoreMrFolder())!.readBattles, undefined)
  const log = parseBattleList([
    'ranked\t1234567890\tryu\t2024-03-01T00:00:00.000Z\t1508',
    '2024/02/29 09:15\tL\tWIN\t0\tテスト\tリュウ\tC\tMASTER\tSteam\t1500\t相手\tJP\tM\tMASTER\tCrossPlatform\t1500',
  ].join('\n'))
  state.content = '\uFEFF' + JSON.stringify(log).padEnd(MR_FILE_MAX_BYTES + 1)
  assert.equal(await restored.readBattles!(), state.content)
  state.permission = 'prompt'
  await assert.rejects(restored.readBattles!(), { code: 'permission' })
  assert.equal(state.prompts, 0)
  state.permission = 'granted'
  state.content = JSON.stringify(log).replaceAll('1234567890', '1234567891')
  await assert.rejects(restored.readBattles!(), { code: 'invalid' })
  state.content = first
  await assert.rejects(restored.readBattles!(), { code: 'invalid' })
  assert.equal(state.creates, 0)
})

test('フォルダ登録に非対応なら自動復元を行わない', async () => {
  assert.equal(browserFolderSupported(), false)
  assert.equal(await restoreMrFolder(), null)
  await assert.rejects(chooseMrFolder(), { code: 'unavailable' })
})

test('親フォルダを選んでも登録するのは専用フォルダだけで、変更キャンセル後も復元できる', async t => {
  const { state, browser, root, settings } = mockBrowser(t)
  assert.equal(await restoreMrFolder(), null)
  const store = (await chooseMrFolder())!
  assert.equal(store.label, 'Documents / OD LAB / MR推移 / ken.json')
  assert.equal(await store.read(), null)
  assert.equal(state.creates, 0)
  assert.equal(state.content, null)
  await store.save(null, first)
  assert.deepEqual([...settings.values()], [{ root, label: 'Documents / OD LAB' }])
  browser.target = root
  state.cancelled = true
  assert.equal(await chooseMrFolder(), null)
  const restored = (await restoreMrFolder())!
  assert.equal(restored.label, store.label)
  assert.equal(await restored.read(), first)
  state.cancelled = false
  assert.equal((await chooseMrFolder())!.label, 'OD LAB / MR推移 / ken.json')
})

test('再訪時の読み書きで許可を自動要求せず、明示的な再許可後に同じファイルを開く', async t => {
  const { state } = mockBrowser(t)
  await chooseMrFolder()
  state.content = first
  state.permission = 'prompt'
  const restored = (await restoreMrFolder())!
  await assert.rejects(restored.read(), { code: 'permission' })
  await assert.rejects(restored.save(first, next), { code: 'permission' })
  assert.equal(state.prompts, 0)
  await authorizeMrFolder(restored)
  assert.equal(state.prompts, 1)
  assert.equal(await restored.read(), first)
})

test('破損・サイズ超過・別の操作で更新されたファイルを上書きしない', async t => {
  const { state } = mockBrowser(t)
  const store = (await chooseMrFolder())!
  await assert.rejects(store.save(null, '{}'), { code: 'invalid' })
  assert.equal(state.creates, 0)
  for (const bad of ['', '{', ' '.repeat(MR_FILE_MAX_BYTES) + first]) {
    state.content = bad
    await assert.rejects(store.save(null, next), { code: 'invalid' })
    assert.equal(state.content, bad)
  }
  state.content = '\uFEFF' + first
  assert.equal(await store.read(), state.content)
  await assert.rejects(store.save(first, next), { code: 'conflict' })
  state.content = null
  await assert.rejects(store.save(first, next), { code: 'conflict' })
  assert.equal(state.creates, 0)
  state.content = first
  state.afterWrite = () => { state.content = first + ' ' }
  await assert.rejects(store.save(first, next), { code: 'conflict' })
  assert.equal(state.aborts, 1)
  assert.equal(state.content, first + ' ')
})

test('保存中の許可切れでも原本を保ち、再試行で保存できる', async t => {
  const { state } = mockBrowser(t)
  const store = (await chooseMrFolder())!
  state.content = first
  state.failClose = true
  await assert.rejects(store.save(first, next), { code: 'permission' })
  assert.equal(state.content, first)
  assert.equal(state.aborts, 1)
  state.failClose = false
  await store.save(first, next)
  assert.equal(await store.read(), next)
})

test('初回保存の失敗時には作成直後の空ファイルだけを片付ける', async t => {
  const { state } = mockBrowser(t)
  const store = (await chooseMrFolder())!
  state.failClose = true
  await assert.rejects(store.save(null, first), { code: 'permission' })
  assert.equal(state.content, null)
  state.failClose = false
  state.afterWrite = () => { state.content = next }
  await assert.rejects(store.save(null, first), { code: 'conflict' })
  assert.equal(state.content, next)
})

test('同時保存では最初の記録を保持し、別のタブの古い保存を拒否する', { skip: !navigator.locks }, async t => {
  const { state } = mockBrowser(t)
  const a = (await chooseMrFolder())!
  const b = (await restoreMrFolder())!
  const [initial, stale] = await Promise.allSettled([a.save(null, first), b.save(null, next)])
  assert.equal(initial.status, 'fulfilled')
  assert.equal(stale.status, 'rejected')
  assert.equal(stale.reason.code, 'conflict')
  assert.equal(state.content, first)
})
