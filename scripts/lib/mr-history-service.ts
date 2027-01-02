import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { lstat, mkdir, open, rename, unlink } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'
import type { Plugin } from 'vite'
import { parseBattleFile } from '../../src/lib/mrBattleLog.ts'
import {
  isMrTarget, MR_BATTLE_FILE_MAX_BYTES, MR_FILE_MAX_BYTES, mrBattleFilename, mrFilename, MrStorageError, parseMrFile,
  type MrTarget,
} from '../../src/lib/mrHistoryFile.ts'

// Resolve the Windows known folder, including redirection to OneDrive, as in arknights_2.
export async function documentsPath(): Promise<string> {
  if (process.platform !== 'win32') return join(homedir(), 'Documents')
  const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    '[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([Environment]::GetFolderPath('
    + '[Environment+SpecialFolder]::MyDocuments, [Environment+SpecialFolderOption]::DoNotVerify)))',
  ], { windowsHide: true, timeout: 10000, encoding: 'utf8' })
  return Buffer.from(stdout.trim(), 'base64').toString('utf8')
}

function hasCode(error: unknown, code: string) {
  return (error as NodeJS.ErrnoException)?.code === code
}

// The client cannot choose a path. Only the system's Documents directory may be redirected.
async function historyPath(documents: string, create: boolean, filename: string): Promise<string> {
  if (!isAbsolute(documents)) throw new MrStorageError('storage')
  let directory = documents
  for (const name of ['OD LAB', 'MR推移']) {
    directory = join(directory, name)
    if (create) await mkdir(directory, { recursive: true, mode: 0o700 })
    if (!(await lstat(directory)).isDirectory()) throw new MrStorageError('storage')
  }
  return join(directory, filename)
}

async function readRecord(documents: string, filename: string, limit: number): Promise<string | null> {
  try {
    const path = await historyPath(documents, false, filename)
    const info = await lstat(path)
    if (!info.isFile() || info.nlink !== 1 || info.size > limit) throw new MrStorageError('invalid')
    const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
    try {
      const opened = await file.stat()
      if (opened.ino !== info.ino || opened.dev !== info.dev || opened.size !== info.size) throw new MrStorageError('conflict')
      const bytes = Buffer.alloc(info.size + 1)
      if ((await file.read(bytes)).bytesRead !== info.size) throw new MrStorageError('conflict')
      try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, info.size)) }
      catch { throw new MrStorageError('invalid') }
    } finally { await file.close() }
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return null
    throw error
  }
}

async function readHistory(documents: string, target?: MrTarget) {
  const content = await readRecord(documents, mrFilename(target), MR_FILE_MAX_BYTES)
  if (content !== null) parseMrFile(content, target)
  return content
}

async function readBattles(documents: string, target: MrTarget) {
  const content = await readRecord(documents, mrBattleFilename(target), MR_BATTLE_FILE_MAX_BYTES)
  if (content !== null) parseBattleFile(content, target)
  return content
}

async function saveHistory(documents: string, expected: string | null, content: string, target?: MrTarget) {
  parseMrFile(content, target)
  const path = await historyPath(documents, true, mrFilename(target))
  // The exclusive staging file doubles as a lock across local development/preview servers.
  const staging = path + '.tmp'
  const file = await open(staging, 'wx', 0o600).catch(error => {
    if (hasCode(error, 'EEXIST')) throw new MrStorageError('conflict')
    throw error
  })
  try {
    try {
      await file.writeFile(content)
      await file.sync()
    } finally { await file.close() }
    if (await readHistory(documents, target) !== expected) throw new MrStorageError('conflict')
    await rename(staging, path)
  } catch (error) {
    await unlink(staging).catch(() => {})
    throw error
  }
}

function sameOrigin(request: IncomingMessage) {
  const { headers, socket } = request
  const host = headers.host
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(socket.remoteAddress ?? '')
    || !host || !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/.test(host)
    || headers['x-od-lab-mr'] !== '1'
    || headers['sec-fetch-site'] !== undefined && headers['sec-fetch-site'] !== 'same-origin') return false
  const secure = 'encrypted' in socket && socket.encrypted
  const port = /:(\d+)$/.exec(host)?.[1] ?? (secure ? '443' : '80')
  return Number(port) === socket.localPort && headers.origin === (secure ? 'https://' : 'http://') + host
}

// Limit both JSON strings plus escaping and the outer request envelope.
const MAX_BODY = 4 * MR_FILE_MAX_BYTES + 1024

export function createMrHistoryMiddleware(documents = process.env.OD_LAB_TEST_DOCUMENTS) {
  return async (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    if (request.url !== '/sf6/__mr-history') return next()
    function reply(status: number, content: string | null = null) {
      response.statusCode = status
      // Vite may set CORS headers for requests from other loopback origins.
      for (const name of response.getHeaderNames()) if (name.startsWith('access-control-')) response.removeHeader(name)
      response.setHeader('Content-Type', 'application/json; charset=utf-8')
      response.setHeader('Cache-Control', 'no-store')
      response.setHeader('X-Content-Type-Options', 'nosniff')
      response.end(JSON.stringify(status === 200 ? { content } : { error: status }))
    }
    if (request.method !== 'POST') return reply(405)
    if (!sameOrigin(request)) return reply(403)
    if (request.headers['content-encoding'] ||
      !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers['content-type'] ?? '')) return reply(415)
    if (Number(request.headers['content-length']) > MAX_BODY) {
      request.resume()
      return reply(413)
    }
    let body
    try {
      const chunks: Buffer[] = []
      let length = 0
      for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        length += chunk.length
        if (length > MAX_BODY) {
          request.resume()
          return reply(413)
        }
        chunks.push(chunk)
      }
      body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, length)))
    } catch { return reply(400) }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400)
    const target = body.target
    if (target !== undefined && !isMrTarget(target)) return reply(400)
    const fieldCount = Object.keys(body).length - (target === undefined ? 0 : 1)
    const reading = body.action === 'read' && fieldCount === 1
    const readingBattles = body.action === 'readBattles' && target !== undefined && fieldCount === 1
    const saving = body.action === 'save' && fieldCount === 3
      && (body.expected === null || typeof body.expected === 'string') && typeof body.content === 'string'
    if (!reading && !readingBattles && !saving) return reply(400)
    try {
      documents ??= await documentsPath()
      if (reading) return reply(200, await readHistory(documents, target))
      if (readingBattles) return reply(200, await readBattles(documents, target))
      await saveHistory(documents, body.expected, body.content, target)
      reply(200, body.content)
    } catch (error) {
      if (error instanceof MrStorageError && error.code === 'conflict') return reply(409)
      if (error instanceof MrStorageError && error.code === 'invalid') return reply(422)
      reply(500)
    }
  }
}

export function mrHistoryPlugin(): Plugin {
  const middleware = createMrHistoryMiddleware()
  return {
    name: 'local-mr-history', apply: 'serve',
    configureServer(server) { server.middlewares.use(middleware) },
    configurePreviewServer(server) { server.middlewares.use(middleware) },
  }
}
