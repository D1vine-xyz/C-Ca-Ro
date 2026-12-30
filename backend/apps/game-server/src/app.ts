import { createNeuralEngine } from '@caro/ai-engine/neural-server'
import { existsSync } from 'node:fs'
import { isIP } from 'node:net'
import type { IncomingMessage } from 'node:http'
import { basename, dirname } from 'node:path'
import rateLimit from '@fastify/rate-limit'
import staticFiles from '@fastify/static'
import Fastify from 'fastify'
import { Server } from 'socket.io'
import { onlineCommandSchema, tokenSchema } from '@caro/shared-types/online'
import type { Guest, ToClientEvents, ToServerEvents } from '@caro/shared-types/online'
import { adminRoutes } from './admin.js'
import { dailyRoutes } from './daily.js'
import { reviewRoutes } from './review.js'
import { achievementsRoutes } from './achievements.js'
import { friendRoutes } from './friends.js'
import { turnDuelRoutes } from './turn-duel.js'
import { historyRoutes } from './history.js'
import { Lobby } from './lobby.js'
import { publicRoomRoutes } from './public-rooms.js'
import { now, rejected } from './room.js'
import type { QueueIndex } from './queue.js'
import type { Repository } from './repository.js'
import { accountRoutes, accountSession, sessionHash, tokenDigest } from './accounts.js'
import { allowedOrigin, nativeOrigins, sameOrigin } from './origin.js'

interface SocketData { guest: Guest; session: string; expiresAt: number }
interface Options {
  readonly repository: Repository
  readonly queue: QueueIndex
  readonly clock?: () => number
  readonly assetRoot?: string
  readonly logger?: boolean
  readonly lanUrl?: string | undefined
  readonly publicUrl?: string | undefined
  readonly cloudflare?: boolean
  readonly demoApk?: string | undefined
  readonly lan?: { allowsPeer: (address: string) => boolean } | undefined
}
export async function gameServer(options: Options) {
  const tunnelHost = options.cloudflare && options.publicUrl ? new URL(options.publicUrl) : null
  if (options.cloudflare && (tunnelHost?.protocol !== 'https:' || options.lan)) {
    throw new Error('Cloudflare requires an HTTPS CARO_PUBLIC_URL outside LAN mode')
  }
  function tunnelClient(request: IncomingMessage): string | null {
    const address = request.headers['cf-connecting-ip']
    if (!tunnelHost || request.socket.remoteAddress !== '127.0.0.1'
      || request.headers.host !== tunnelHost.host || request.headers['x-forwarded-proto'] !== 'https'
      || typeof address !== 'string' || !isIP(address)) return null
    return address
  }
  const clock = options.clock ?? now
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 16 * 1024 })
  const lobby = new Lobby(options.repository, options.queue, clock)
  app.addHook('onRoute', route => {
    // A fresh PWA loads and precaches several files, often from the same LAN address.
    if (route.url === '/*') route.config = { ...route.config, rateLimit: { max: 600 } }
  })
  if (tunnelHost) {
    app.addHook('onRequest', async (request, reply) => {
      if (!tunnelClient(request.raw)) return reply.code(403).send({ error: 'tunnel-required' })
      if (request.url.startsWith('/api/')) reply.header('Cache-Control', 'private, no-store')
    })
  }
  await app.register(rateLimit, {
    max: 120, timeWindow: '1 minute',
    keyGenerator: request => tunnelClient(request.raw) ?? request.ip,
  })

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
    if (!await accountSession(options.repository.database, sessionHash(request.headers))) {
      return reply.code(401).send({ error: 'session-required' })
    }
    const result = await neural.respond(request.body)
    return reply.code(result.status).send(result.body)
  })
  historyRoutes(app, options.repository.database)
  publicRoomRoutes(app, lobby, options.repository.database)
  dailyRoutes(app, options.repository.database)
  reviewRoutes(app, options.repository.database)
  achievementsRoutes(app, options.repository.database)
  app.get('/api/caro/health', async (_request, reply) => reply.header('Cache-Control', 'no-store').send({
    online: true, lan: !!options.lan, accounts: !!options.repository.database, lanUrl: options.lanUrl, publicUrl: options.publicUrl,
  }))
  app.post('/api/caro/guest', async (_request, reply) => reply.code(401).send({ error: 'session-required' }))
  app.get('/api/caro/leaderboard', async (_request, reply) =>
    reply.header('Cache-Control', 'no-store').send(await options.repository.leaderboard()))

  if (options.assetRoot && existsSync(options.assetRoot)) {
    await app.register(staticFiles, {
      root: options.assetRoot, maxAge: 0,
      allowedPath: path => !tunnelHost || !path.toLowerCase().endsWith('.apk'),
    })
    const apk = options.demoApk
    if (!tunnelHost && apk) {
      app.get('/downloads/Caro-Omni-debug.apk', async (_request, reply) =>
        reply.header('Cache-Control', 'no-store').sendFile(basename(apk), dirname(apk)))
    }
  }

  const io = new Server<ToServerEvents, ToClientEvents, Record<never, never>, SocketData>(app.server, {
    path: '/socket.io/',
    maxHttpBufferSize: 16 * 1024,
    pingInterval: 5000,
    pingTimeout: 5000,
    cors: { origin: nativeOrigins },
    allowRequest: (request, callback) => callback(null, (!tunnelHost || !!tunnelClient(request))
      && (!options.lan || options.lan.allowsPeer(request.socket.remoteAddress ?? ''))
      && allowedOrigin(request.headers.origin, request.headers.host)),
    serveClient: false,
  })
  const notify = (id: string) => io.to('player:' + id).emit('caro:social')
  friendRoutes(app, options.repository.database, lobby, clock, notify)
  turnDuelRoutes(app, options.repository.database, lobby, clock, id => io.to('player:' + id).emit('caro:turn-duel'))
  const revoke = (hash: string) => io.in('session:' + hash).disconnectSockets(true)
  accountRoutes(app, options.repository.database, revoke)
  adminRoutes(app, options.repository.database, lobby, revoke)
  io.use(async (socket, next) => {
    const auth: unknown = socket.handshake.auth
    try {
      const nativeToken = typeof auth === 'object' && auth !== null && 'sessionToken' in auth
        ? tokenSchema.safeParse(auth.sessionToken) : undefined
      if (nativeToken && !nativeToken.success) { next(new Error('invalid-session')); return }
      const hash = nativeToken ? tokenDigest(nativeToken.data) : sessionHash(socket.handshake.headers)
      const session = await accountSession(options.repository.database, hash)
      if (!session || !hash) { next(new Error('invalid-session')); return }
      const { email: _email, ...profile } = session.user
      socket.data.guest = profile
      socket.data.session = hash
      socket.data.expiresAt = session.expiresAt.getTime()
      next()
    } catch {
      next(new Error('session-unavailable'))
    }
  })

  io.on('connection', (socket) => {
    void socket.join(['session:' + socket.data.session, 'player:' + socket.data.guest.id])
    const timer = setTimeout(() => socket.disconnect(true), Math.max(0, socket.data.expiresAt - Date.now()))
    socket.once('disconnect', () => clearTimeout(timer))
    const link = lobby.attach(socket.data.guest, (snapshot) => socket.emit('caro:sync', snapshot))
    let allowed = 20
    let since = clock()
    function allowEvent(): boolean {
      const at = clock()
      if (at - since >= 1000) { allowed = 20; since = at }
      allowed -= 1
      return allowed >= 0
    }
    socket.on('caro:ping', ack => {
      if (typeof ack === 'function' && allowEvent()) ack(lobby.stats())
    })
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
