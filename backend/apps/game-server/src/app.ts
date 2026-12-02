import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import rateLimit from '@fastify/rate-limit'
import staticFiles from '@fastify/static'
import Fastify from 'fastify'
import { Server } from 'socket.io'
import { onlineCommandSchema, tokenSchema } from '@caro/shared-types/online'
import type { Guest, ToClientEvents, ToServerEvents } from '@caro/shared-types/online'
import { Lobby } from './lobby.js'
import { now, rejected } from './room.js'
import type { QueueIndex } from './queue.js'
import type { Repository } from './repository.js'

interface SocketData { guest: Guest }
interface Options {
  readonly repository: Repository
  readonly queue: QueueIndex
  readonly clock?: () => number
  readonly assetRoot?: string
  readonly logger?: boolean
}
const digest = (token: string): string => createHash('sha256').update(token).digest('hex')

function sameOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true
  try { return new URL(origin).host === host } catch { return false }
}

export async function gameServer(options: Options) {
  const clock = options.clock ?? now
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 16 * 1024 })
  const lobby = new Lobby(options.repository, options.queue, clock)
  await app.register(rateLimit, { max: 120, timeWindow: '1 minute' })

  app.addHook('onRequest', async (request, reply) => {
    if (request.url.startsWith('/api/caro/') && !sameOrigin(request.headers.origin, request.headers.host)) {
      return reply.code(403).send({ error: 'same-origin' })
    }
  })
  app.get('/api/caro/health', async (_request, reply) => reply.header('Cache-Control', 'no-store').send({ online: true }))
  app.post('/api/caro/guest', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (_request, reply) => {
    const id = randomUUID()
    const token = randomBytes(32).toString('base64url')
    const guest: Guest = { id, username: 'Guest_' + id.replaceAll('-', '').slice(0, 12).toUpperCase(), eloRating: 1200, wins: 0, losses: 0, draws: 0 }
    await options.repository.create(guest, digest(token))
    return reply.code(201).header('Cache-Control', 'no-store').send({ token, profile: guest })
  })
  app.get('/api/caro/leaderboard', async (_request, reply) =>
    reply.header('Cache-Control', 'no-store').send(await options.repository.leaderboard()))

  if (options.assetRoot && existsSync(options.assetRoot)) {
    await app.register(staticFiles, { root: options.assetRoot, maxAge: 0 })
  }

  const io = new Server<ToServerEvents, ToClientEvents, Record<never, never>, SocketData>(app.server, {
    path: '/socket.io/',
    maxHttpBufferSize: 16 * 1024,
    pingInterval: 5000,
    pingTimeout: 5000,
    allowRequest: (request, callback) => callback(null, sameOrigin(request.headers.origin, request.headers.host)),
    serveClient: false,
  })
  io.use(async (socket, next) => {
    const auth: unknown = socket.handshake.auth
    const token = typeof auth === 'object' && auth !== null && 'token' in auth ? auth.token : undefined
    const parsed = tokenSchema.safeParse(token)
    if (!parsed.success) { next(new Error('invalid-session')); return }
    try {
      const guest = await options.repository.verify(digest(parsed.data))
      if (!guest) { next(new Error('invalid-session')); return }
      socket.data.guest = guest
      next()
    } catch {
      next(new Error('session-unavailable'))
    }
  })

  io.on('connection', (socket) => {
    const link = lobby.attach(socket.data.guest, (snapshot) => socket.emit('caro:sync', snapshot))
    let allowed = 20
    let since = clock()
    socket.on('caro:command', (input, ack) => {
      if (typeof ack !== 'function') return
      const at = clock()
      if (at - since >= 1000) { allowed = 20; since = at }
      allowed -= 1
      if (allowed < 0) { ack(rejected('rate-limit')); return }
      const parsed = onlineCommandSchema.safeParse(input)
      if (!parsed.success) { ack(rejected('invalid-input')); return }
      void link.perform(parsed.data).then(ack).catch((error: unknown) => {
        app.log.error(error)
        ack(rejected('server-error'))
      })
    })
    socket.on('disconnect', () => link.disconnect())
  })

  const tick = setInterval(() => lobby.sweep(clock()), 150)
  const match = setInterval(() => void lobby.match(), 350)
  tick.unref()
  match.unref()
  app.addHook('preClose', async () => {
    clearInterval(tick)
    clearInterval(match)
    io.disconnectSockets(true)
    io.engine.close()
  })
  app.addHook('onClose', async () => {
    await lobby.close()
    await Promise.all([options.repository.close(), options.queue.close()])
  })
  return app
}
