import { lstat, mkdir, mkdtemp, open, rename, unlink, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { basename, isAbsolute, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import { formatMrFile, MR_BATTLE_FILE_MAX_BYTES, MR_FILE_MAX_BYTES, mrBattleFilename, mrFilename, parseMrFile } from '../src/lib/mrHistoryFile.ts'
import { battleGaps, battleRatings, mergeBattleLogs, parseBattleList, parseBattleLog } from './lib/mr-battle-log.ts'
import { documentsPath } from './lib/mr-history-service.ts'

const conflict = '保存中の操作または変更を検出しました。既存のファイルと一時ファイルを確認してください。'

async function info(path: string) {
  return lstat(path).catch(error => {
    if (error.code === 'ENOENT') return null
    throw error
  })
}

async function checkDirectory(path: string, create: boolean) {
  if (!isAbsolute(path)) throw new Error('保存先は絶対パスで指定してください。')
  if (create) await mkdir(path, { recursive: true, mode: 0o700 })
  const stat = await info(path)
  if (stat && !stat.isDirectory()) throw new Error('保存先には通常のフォルダを指定してください。')
}

async function read(path: string, limit = MR_BATTLE_FILE_MAX_BYTES) {
  const stat = await info(path)
  if (!stat) return null
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > limit) throw new Error('ファイルの種類または容量が不正です。')
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const opened = await file.stat()
    if (opened.ino !== stat.ino || opened.dev !== stat.dev || opened.size !== stat.size) throw new Error(conflict)
    const bytes = await file.readFile()
    if (bytes.length !== stat.size) throw new Error(conflict)
    // Preserve byte-for-byte backups, including any UTF-8 BOM.
    try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) }
    catch { throw new Error('ファイルをUTF-8で保存してください。') }
  } finally { await file.close() }
}

function parseLog(text: string) {
  let json: unknown
  try { json = JSON.parse(text.trim()) }
  catch { throw new Error('対戦履歴のJSONを読み取れません。') }
  return parseBattleLog(json)
}

type Output = { path: string; before: string | null; after: string }

async function commit(directory: string, mr: Output, log: Output) {
  // Acquire the same .tmp lock as the local MR editor first, and keep it until the last rename.
  const owned = new Set<string>()
  async function stage(path: string, text: string) {
    const file = await open(path + '.tmp', 'wx', 0o600).catch(error => {
      if (error.code === 'EEXIST') throw new Error(conflict)
      throw error
    })
    owned.add(path)
    try {
      await file.writeFile(text)
      await file.sync()
    } finally { await file.close() }
  }
  async function replace(path: string) {
    await rename(path + '.tmp', path)
    owned.delete(path)
  }
  try {
    await stage(mr.path, mr.after)
    await stage(log.path, log.after)
    const existing = [mr, log].filter(item => item.before !== null)
    if (existing.length) {
      const backups = join(directory, 'backups')
      await checkDirectory(backups, true)
      const folder = await mkdtemp(join(backups, new Date().toISOString().replaceAll(':', '-') + '-'))
      for (const item of existing) {
        await writeFile(join(folder, basename(item.path)), item.before!, { flag: 'wx', mode: 0o600 })
      }
    }
    if (await read(log.path) !== log.before || await read(mr.path, MR_FILE_MAX_BYTES) !== mr.before) throw new Error(conflict)
    await replace(log.path)
    if (mr.before !== mr.after) {
      try { await replace(mr.path) }
      catch (error) {
        // Restore the sidecar only if it is still our version.
        if (await read(log.path) === log.after) {
          if (log.before === null) await unlink(log.path)
          else {
            await stage(log.path, log.before)
            await replace(log.path)
          }
        }
        throw error
      }
    }
  } finally {
    for (const path of owned) await unlink(path + '.tmp').catch(() => {})
  }
}

export async function importMrBattleLog(args: string[]) {
  const { values } = parseArgs({ args, options: {
    input: { type: 'string' }, directory: { type: 'string' }, write: { type: 'boolean', default: false },
  } })
  if (!values.input) throw new Error('--input で対戦履歴のTSVまたはJSONを指定してください。')
  const source = await read(values.input)
  if (source === null) throw new Error('入力ファイルが見つかりません。')
  const incoming = values.input.toLowerCase().endsWith('.tsv') ? parseBattleList(source) : parseLog(source)
  const target = { playerId: incoming.playerId, character: incoming.character }
  let directory = values.directory
  if (directory === undefined) {
    const root = join(await documentsPath(), 'OD LAB')
    await checkDirectory(root, false)
    directory = join(root, 'MR推移')
  }
  await checkDirectory(directory, false)
  const mrPath = join(directory, mrFilename(target))
  const logPath = join(directory, mrBattleFilename(target))
  if (await info(mrPath + '.tmp') || await info(logPath + '.tmp')) throw new Error(conflict)
  const original = await read(mrPath, MR_FILE_MAX_BYTES)
  const saved = await read(logPath)
  const previous = saved === null ? undefined : parseLog(saved)
  const oldRecord = original === null ? undefined : parseMrFile(original, target)
  const merged = mergeBattleLogs(previous, incoming)
  const ratings = battleRatings(merged)
  const gaps = battleGaps(merged)
  const unchanged = isDeepStrictEqual(oldRecord, { values: ratings, gaps })
  if (previous) {
    if (!isDeepStrictEqual(oldRecord, { values: battleRatings(previous), gaps: battleGaps(previous) })) {
      throw new Error('保存済みのMR記録と対戦履歴が一致しません。手動変更を確認してください。')
    }
  } else if (oldRecord && !unchanged && (oldRecord.gaps.length || gaps.length ||
    !`,${ratings.join(',')},`.includes(`,${oldRecord.values.join(',')},`))) {
    // Without match identities a flat sequence must never verify a join across a break.
    throw new Error('保存済みの全試合と連続して一致するMRがありません。')
  }

  const after = unchanged ? original! : formatMrFile(ratings, target, gaps)
  const logText = JSON.stringify(merged, null, 2) + '\n'
  if (Buffer.byteLength(logText) > MR_BATTLE_FILE_MAX_BYTES) throw new Error('対戦履歴の容量が上限を超えました。')
  const changed = !isDeepStrictEqual(previous, merged)
  if (values.write && changed) {
    await checkDirectory(directory, true)
    await commit(directory, { path: mrPath, before: original, after }, { path: logPath, before: saved, after: logText })
  }
  return { matches: merged.matches.length, added: merged.matches.length - (previous?.matches.length ?? 0),
    changed, written: changed && values.write, mrChanged: !unchanged, ...(gaps.length > 0 && { gapCount: gaps.length }) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  importMrBattleLog(process.argv.slice(2)).then(result => {
    const action = !result.changed ? '変更なし' : result.written ? '保存完了' : '確認のみ（保存には --write が必要です）'
    const gaps = result.gapCount ? `　欠測 ${result.gapCount}か所（試合数不明）` : ''
    console.log(`${action}　対戦履歴 ${result.matches}戦　追加 ${result.added}戦　MR記録 ${result.mrChanged ? '変更あり' : '変更なし'}${gaps}`)
  }).catch(error => {
    console.error(error?.code?.startsWith('ERR_PARSE_ARGS') ? '--input <TSV|JSON> [--write] [--directory <保存先の絶対パス>]' :
      error?.code && !['invalid', 'storage', 'conflict'].includes(error.code) ? 'ファイルの読み書きに失敗しました。保存先と権限を確認してください。' : error.message)
    process.exitCode = 1
  })
}
