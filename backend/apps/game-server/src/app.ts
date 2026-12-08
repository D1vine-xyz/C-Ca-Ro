import { createNeuralEngine } from '@caro/ai-engine/neural-server'
import { randomBytes, randomUUID } from 'node:crypto'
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
import { accountRoutes, accountSession, sessionHash, tokenDigest } from './accounts.js'
import { allowedOrigin, nativeOrigins, sameOrigin } from './origin.js'

interface SocketData { guest: Guest; session: string; expiresAt?: number }
interface Options {
  readonly repository: Repository
  readonly queue: QueueIndex
  readonly clock?: () => number
  readonly assetRoot?: string
  readonly logger?: boolean
  readonly lanUrl?: string | undefined
  readonly publicUrl?: string | undefined
  readonly lan?: { allowsPeer: (address: string) => boolean } | undefined
}
export async function gameServer(options: Options) {
  const clock = options.clock ?? now
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 16 * 1024 })
  const lobby = new Lobby(options.repository, options.queue, clock)
  await app.register(rateLimit, { max: 120, timeWindow: '1 minute' })

  app.addHook('onRequest', async (request, reply) => {
    if (options.lan && !options.lan.allowsPeer(request.ip)) {
      return reply.code(403).send({ error: 'lan-only' })
    }
    if (!request.url.startsWith('/api/caro/')) return
    const { origin, host } = request.headers
    reply.header('Vary', 'Origin')
    if (!allowedOrigin(origin, host)) {
      return reply.code(403).send({ error: 'same-origin' })
    }
    if (origin && nativeOrigins.includes(origin)) reply.header('Access-Control-Allow-Origin', origin)
    if (origin && !sameOrigin(origin, host) && request.method === 'POST'
      && ['/api/caro/auth/login', '/api/caro/auth/register'].includes(request.routeOptions.url ?? '')
      && request.headers['x-caro-session'] !== 'bearer') {
      return reply.code(400).send({ error: 'bearer-session-required' })
    }
  })
  app.options('/api/caro/*', async (_request, reply) => reply
    .header('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS')
    .header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Caro-Session')
    .code(204).send())
  const neural = createNeuralEngine()
  app.addHook('onClose', async () => neural.close())
  app.post('/api/caro/neural-move', { bodyLimit: 192 * 1024, config: { rateLimit: { max: 35, timeWindow: '1 minute' } } }, async (request, reply) => {
    const result = await neural.respond(request.body)
    return reply.code(result.status).send(result.body)
  })
  app.get('/api/caro/health', async (_request, reply) => reply.header('Cache-Control', 'no-store').send({
    online: true, lan: !!options.lan, accounts: !!options.repository.database, lanUrl: options.lanUrl, publicUrl: options.publicUrl,
  }))
  app.post('/api/caro/guest', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (_request, reply) => {
    const id = randomUUID()
    const token = randomBytes(32).toString('base64url')
    const guest: Guest = { id, username: 'Guest_' + id.replaceAll('-', '').slice(0, 12).toUpperCase(), eloRating: 1200, wins: 0, losses: 0, draws: 0 }
    await options.repository.create(guest, tokenDigest(token))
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
    cors: { origin: nativeOrigins },
    allowRequest: (request, callback) => callback(null, (!options.lan || options.lan.allowsPeer(request.socket.remoteAddress ?? ''))
      && allowedOrigin(request.headers.origin, request.headers.host)),
    serveClient: false,
  })
  accountRoutes(app, options.repository.database, hash => io.in('session:' + hash).disconnectSockets(true))
  io.use(async (socket, next) => {
    const auth: unknown = socket.handshake.auth
    const token = typeof auth === 'object' && auth !== null && 'token' in auth ? auth.token : undefined
    const parsed = tokenSchema.safeParse(token)
    try {
      const nativeToken = typeof auth === 'object' && auth !== null && 'sessionToken' in auth
        ? tokenSchema.safeParse(auth.sessionToken) : undefined
      if (nativeToken && !nativeToken.success) { next(new Error('invalid-session')); return }
      const hash = nativeToken ? tokenDigest(nativeToken.data) : sessionHash(socket.handshake.headers)
      const session = await accountSession(options.repository.database, hash)
      if (session && hash) {
        const { email: _email, ...profile } = session.user
        socket.data.guest = profile
        socket.data.session = hash
        socket.data.expiresAt = session.expiresAt.getTime()
        next()
        return
      }
      if (nativeToken || !parsed.success) { next(new Error('invalid-session')); return }
      const guestHash = tokenDigest(parsed.data)
      const guest = await options.repository.verify(guestHash)
      if (!guest) { next(new Error('invalid-session')); return }
      socket.data.guest = guest
      socket.data.session = guestHash
      next()
    } catch {
      next(new Error('session-unavailable'))
    }
  })

  io.on('connection', (socket) => {
    void socket.join('session:' + socket.data.session)
    if (socket.data.expiresAt) {
      const timer = setTimeout(() => socket.disconnect(true), Math.max(0, socket.data.expiresAt - Date.now()))
      socket.once('disconnect', () => clearTimeout(timer))
    }
    const link = lobby.attach(socket.data.guest, (snapshot) => socket.emit('caro:sync', snapshot))
    let allowed = 20
    let since = clock()
    function allowEvent(): boolean {
      const at = clock()
      if (at - since >= 1000) { allowed = 20; since = at }
      allowed -= 1
      return allowed >= 0
    }
    socket.on('caro:resync', ack => {
      if (typeof ack !== 'function' || !allowEvent()) return
      link.resync()
      ack()
    })
    socket.on('caro:command', (input, ack) => {
      if (typeof ack !== 'function') return
      if (!allowEvent()) { ack(rejected('rate-limit')); return }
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
