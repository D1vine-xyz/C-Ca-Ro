import { createNeuralEngine } from '@caro/ai-engine/neural-server'
import { readFile, readdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { replay, RecordError } from '@caro/game-core'
import { CudaBoardError, searchCuda } from '@caro/ai-engine/cuda'
import { aiRequestSchema } from '@caro/ai-engine/protocol'
import { refineInWorker } from './refine.js'
import { openCuda } from './native.js'
import { accountClient, supportsAuthRoute } from './account-client.js'

const dist = fileURLToPath(new URL('../../../../frontend/apps/web-client/dist/', import.meta.url))
const route = '/__caro/cuda'
const maxBody = 192 * 1024
const mime: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp',
}

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(body))
}

async function payload(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)
    bytes += data.length
    if (bytes > maxBody) throw new RangeError('Request is too large')
    chunks.push(data)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
}

async function assets() {
  const map = new Map<string, { bytes: Buffer; mime: string }>()
  const entries = await readdir(dist, { recursive: true, withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isFile() || entry.name === 'sw.js') continue
    const physical = join(entry.parentPath, entry.name)
    const path = '/' + relative(dist, physical).replaceAll('\\', '/')
    const bytes = await readFile(physical)
    map.set(path, {
      bytes: path === '/index.html'
        ? Buffer.from(bytes.toString().replace('<html ', '<html data-caro-compute="cuda" ')) : bytes,
      mime: mime[extname(path)] ?? 'application/octet-stream',
    })
  }
  if (!map.has('/index.html')) throw new Error('Build the web client before starting CUDA')
  return map
}

async function main(): Promise<void> {
  const port = Number(process.env.CARO_CUDA_PORT ?? 4180)
  if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new RangeError('Invalid CARO_CUDA_PORT')
  const authPort = Number(process.env.CARO_CUDA_AUTH_PORT ?? process.env.CARO_ONLINE_PORT ?? 4192)
  if (!Number.isInteger(authPort) || authPort < 1 || authPort > 65_535 || authPort === port) {
    throw new RangeError('CARO_CUDA_AUTH_PORT must point to the local Caro Online server')
  }
  const accounts = accountClient(authPort)
  const files = await assets()
  const cuda = await openCuda()
  const neural = createNeuralEngine()
  let occupied = false
  let actualPort = port

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const hosts = ['127.0.0.1:' + actualPort, 'localhost:' + actualPort]
    if (!request.headers.host || !hosts.includes(request.headers.host)) {
      json(response, 403, { error: 'local-only' })
      return
    }
    const origin = request.headers.origin
    if (origin && !hosts.some((host) => origin === 'http://' + host)) {
      json(response, 403, { error: 'same-origin-required' })
      return
    }
    const path = request.url?.split('?')[0]
    if (path && supportsAuthRoute(path, request.method)) {
      let body: unknown
      if (request.method !== 'GET') {
        if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
          json(response, 415, { error: 'invalid-input' })
          return
        }
        try { body = await payload(request) }
        catch (error) {
          json(response, error instanceof RangeError ? 413 : 400, { error: 'invalid-input' })
          return
        }
      }
      try {
        const upstream = await accounts.forward(path, request, body)
        const cookies = upstream.headers.getSetCookie()
        if (cookies.length) response.setHeader('Set-Cookie', cookies)
        json(response, upstream.status, await upstream.json())
      } catch { json(response, 503, { error: 'database-offline' }) }
      return
    }
    if (request.method === 'POST' && (path === route || path === '/api/caro/neural-move')) {
      try {
        if (!await accounts.signedIn(request)) {
          json(response, 401, { error: 'session-required' })
          return
        }
      } catch {
        json(response, 503, { error: 'database-offline' })
        return
      }
    }
    if (path === '/api/caro/neural-move' && request.method === 'POST') {
      if (!request.headers['content-type']?.startsWith('application/json')) {
        json(response, 415, { error: 'json-required' })
        return
      }
      try {
        const result = await neural.respond(await payload(request))
        json(response, result.status, result.body)
      } catch (error) {
        json(response, error instanceof RangeError ? 413 : 400, { error: 'invalid-request' })
      }
      return
    }
    if (path === route && request.method === 'GET') {
      json(response, cuda.available() ? 200 : 503, { backend: 'cuda', device: cuda.device, available: cuda.available() })
      return
    }
    if (path === route && request.method === 'POST') {
      if (!request.headers['content-type']?.startsWith('application/json')) {
        json(response, 415, { error: 'json-required' })
        return
      }
      if (!cuda.available() || occupied) {
        json(response, 503, { error: cuda.available() ? 'cuda-busy' : 'cuda-unavailable' })
        return
      }
      occupied = true
      try {
        const parsed = aiRequestSchema.safeParse(await payload(request))
        if (!parsed.success || parsed.data.record.commands.length > 1024) {
          json(response, 400, { error: 'invalid-request' })
          return
        }
        const { record, difficulty, requestId } = parsed.data
        const result = await searchCuda(replay(record), difficulty, cuda.rank, () => performance.now(),
          request => refineInWorker(record, request))
        if (!response.destroyed) json(response, 200, { type: 'result', requestId, result })
      } catch (error) {
        const status = error instanceof RangeError ? 413
          : error instanceof SyntaxError || error instanceof RecordError ? 400
            : error instanceof CudaBoardError ? 422 : 503
        if (status === 503) console.error('CUDA request failed:', error)
        if (!response.destroyed) json(response, status, { error: status === 422 ? 'cuda-board-limit' : 'cuda-request-failed' })
      } finally {
        occupied = false
      }
      return
    }
    const file = path && files.get(path === '/' ? '/index.html' : path)
    if (file && (request.method === 'GET' || request.method === 'HEAD')) {
      response.writeHead(200, { 'Content-Type': file.mime, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
      response.end(request.method === 'HEAD' ? undefined : file.bytes)
      return
    }
    json(response, 404, { error: 'not-found' })
  }

  const server = createServer((request, response) => {
    void handle(request, response).catch((error: unknown) => {
      console.error(error)
      if (!response.headersSent) json(response, 500, { error: 'internal-error' })
      else response.destroy()
    })
  })
  server.requestTimeout = 8_000
  server.headersTimeout = 5_000
  server.on('error', (error) => { cuda.close(); console.error(error); process.exitCode = 1 })
  const close = () => { server.close(); neural.close(); cuda.close() }
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
  server.listen(port, '127.0.0.1', () => {
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Missing listener address')
    actualPort = address.port
    console.log('CUDA ' + cuda.device + ' · kernel probe ' + cuda.probeMs.toFixed(3) + ' ms')
    console.log('http://127.0.0.1:' + actualPort)
  })
}

void main().catch((error: unknown) => { console.error(error); process.exitCode = 1 })
