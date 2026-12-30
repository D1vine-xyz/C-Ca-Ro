import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { io } from 'socket.io-client'
import type { Socket } from 'socket.io-client'
import { replay } from '@caro/game-core'
import { leaderboardSchema, networkStatsSchema, onlineSyncSchema } from '@caro/shared-types/online'
import type { Guest, OnlineCommand, OnlineConfig, OnlineSync, ToClientEvents, ToServerEvents } from '@caro/shared-types/online'
import { tokenDigest } from '../src/accounts.js'
import { gameServer } from '../src/app.js'
import { memoryRepository, openRepository } from '../src/repository.js'
import { openQueue } from '../src/queue.js'
import { Lobby } from '../src/lobby.js'
import { publicServerOrigin } from '../src/origin.js'

const sessions = vi.hoisted(() => new Map<string, Guest>())

vi.mock(import('../src/accounts.js'), async (original) => {
  const accounts = await original()
  return {
    ...accounts,
    accountSession: async (db, hash) => {
      if (db) return accounts.accountSession(db, hash)
      const profile = hash ? sessions.get(hash) : undefined
      return profile ? { user: { ...profile, email: 'fixture@example.test' }, expiresAt: new Date(Date.now() + 60_000) } : null
    },
  }
})

const config: OnlineConfig = {
  board: { kind: 'fixed', size: 15 },
  rules: { kind: 'caro-vietnamese', overline: false, edgeBlocks: false },
  clock: { kind: 'fischer', initialMs: 30_000, incrementMs: 0 },
}

type Wire = Socket<ToClientEvents, ToServerEvents>
const cleanup: Array<() => Promise<void>> = []

afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close()
  sessions.clear()
})

async function host(publicUrl?: string, databaseUrl?: string) {
  let clock = 12_000
  const repository = await openRepository(databaseUrl)
  const db = repository.database
  const ids: string[] = []
  if (db) cleanup.push(async () => {
    if (!ids.length) return
    const list = ids.map(() => '?').join(',')
    await db.transaction(async query => {
      await query(`DELETE FROM dbo.matches WHERE firstPlayerId IN (${list}) AND secondPlayerId IN (${list})`, ...ids, ...ids)
      await query(`DELETE FROM dbo.users WHERE id IN (${list})`, ...ids)
    })
  })
  const queue = await openQueue(undefined)
  const app = await gameServer({ repository, queue, publicUrl, clock: () => clock })
  cleanup.push(() => app.close())
  const url = await app.listen({ port: 0, host: '127.0.0.1' })

  async function seed() {
    const ticket = randomBytes(32).toString('base64url')
    const id = randomUUID()
    const profile = { id, username: 'Player_' + id.slice(0, 16), eloRating: 1200, wins: 0, losses: 0, draws: 0 }
    const hash = tokenDigest(ticket)
    if (db) {
      // Seed isolated sessions so socket reconnects use SQL without benchmarking password hashing.
      await db.transaction(async query => {
        await query('INSERT INTO dbo.users (id,username,tokenHash,isGuest,email) VALUES (?,?,?,0,?)',
          id, profile.username, tokenDigest(randomUUID()), id + '@example.test')
        await query('INSERT INTO dbo.account_sessions (userId,tokenHash,expiresAt) VALUES (?,?,DATEADD(minute,5,SYSUTCDATETIME()))', id, hash)
      })
      ids.push(id)
    } else {
      sessions.set(hash, profile)
      await repository.create(profile, hash)
    }
    return ticket
  }

  async function client(existing?: string) {
    const ticket = existing ?? await seed()
    const socket: Wire = io(url, { auth: { sessionToken: ticket }, autoConnect: false, transports: ['websocket'], reconnection: false })
    cleanup.push(async () => { socket.disconnect() })
    let last: OnlineSync | null = null
    socket.on('caro:sync', (input) => { last = onlineSyncSchema.parse(input) })

    function wait(predicate: (sync: OnlineSync) => boolean): Promise<OnlineSync> {
      if (last && predicate(last)) return Promise.resolve(last)
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          socket.off('caro:sync', listener)
          reject(new Error('Online state timed out: ' + JSON.stringify(last)))
        }, 4000)
        function listener(input: OnlineSync): void {
          if (!predicate(input)) return
          clearTimeout(timer)
          socket.off('caro:sync', listener)
          resolve(onlineSyncSchema.parse(input))
        }
        socket.on('caro:sync', listener)
      })
    }

    socket.connect()
    await wait(() => true)
    return {
      ticket, socket, wait,
      send: (command: OnlineCommand) => socket.timeout(3000).emitWithAck('caro:command', command),
    }
  }
  return { app, client, db, seed, elapse: (ms: number) => { clock += ms } }
}

it('lists only opted-in, unprotected rooms for signed-in players and tracks availability', async () => {
  const { app, client } = await host()
  const [a, b, watcher, hidden] = await Promise.all([client(), client(), client(), client()])
  const url = '/api/caro/rooms'
  const list = async () => (await app.inject({ url, headers: { authorization: 'Bearer ' + watcher.ticket } })).json<unknown>()
  const create = { type: 'create', config, password: '', spectators: true } as const
  expect((await app.inject({ url })).statusCode).toBe(401)
  await hidden.send(create)
  expect(await list()).toEqual([])
  expect(await a.send({ ...create, password: 'private', publicName: 'Secret' })).toMatchObject({ ok: false })
  expect(await a.send({ ...create, publicName: '   ' })).toMatchObject({ ok: false })
  await a.send({ ...create, publicName: 'Caro Club', bestOf: 5 })
  const { roomId, code, players } = (await a.wait(s => !!s.room)).room!
  expect(await list()).toEqual([{
    code, name: 'Caro Club', host: players.first.profile.username, elo: 1200, bestOf: 5, status: 'waiting',
    spectators: 0, watch: true, config,
  }])
  await b.send({ type: 'join', code, password: '', role: 'player' })
  await watcher.send({ type: 'join', code, password: '', role: 'spectator' })
  expect(await list()).toMatchObject([{ spectators: 1, status: 'playing' }])
  await b.send({ type: 'move', roomId, seqId: 1, intent: { type: 'resign' } })
  expect(await list()).toEqual([])
})

// Opt-in only. Use an ephemeral loopback server, never a configured or public host.
if (process.env.CARO_BENCH_ONLINE === '1') {
  it.each([10, 20, 25, 50, 100])('loopback with %i simultaneous sockets', async count => {
    const { monitorEventLoopDelay } = await import('node:perf_hooks')
    const sql = process.env.CARO_BENCH_SQL === '1'
    const url = process.env.CARO_AUTH_TEST_DATABASE_URL
    if (sql && !url) throw new Error('Set CARO_AUTH_TEST_DATABASE_URL to a migrated test database')
    const { client, db, seed } = await host(undefined, sql ? url : undefined)
    // Finish setup before starting concurrent reads so fixture transactions cannot block socket authentication.
    const tickets: string[] = []
    for (let i = 0; i < count; i++) tickets.push(await seed())
    const peers = await Promise.all(tickets.map(client))
    const pairs = Math.floor(count / 2)
    const spectator = count % 2 ? peers.at(-1) : undefined
    const games = await Promise.all(peers.slice(0, pairs).map(async (a, i) => {
      const b = peers[i + pairs]!
      expect(await a.send({ type: 'create', config, password: '', spectators: i === 0 && !!spectator })).toEqual({ ok: true })
      const { code, roomId } = (await a.wait(s => !!s.room)).room!
      expect(await b.send({ type: 'join', code, password: '', role: 'player' })).toEqual({ ok: true })
      await a.wait(s => s.room?.status === 'playing')
      if (i === 0 && spectator) {
        expect(await spectator.send({ type: 'join', code, password: '', role: 'spectator' })).toEqual({ ok: true })
        await spectator.wait(s => s.room?.role === 'spectator')
      }
      return { a, b, roomId }
    }))
    const delays = monitorEventLoopDelay({ resolution: 10 })
    const latencies: number[] = []
    const deliveries: number[] = []
    const reconnects: number[] = []
    let largestSync = 0
    const cpu = process.cpuUsage()
    const start = performance.now()
    delays.enable()
    try {
      for (let ply = 0; ply < 9; ply++) {
        await Promise.all(games.map(async ({ a, b, roomId }) => {
          const [sender, receiver] = ply % 2 ? [b, a] as const : [a, b] as const
          const t = performance.now()
          const received = receiver.wait(s => s.room?.roomId === roomId && s.room.record.commands.length === ply + 1)
            .then(sync => { deliveries.push(performance.now() - t); return sync })
          const sent = sender.send({
            type: 'move', roomId, seqId: 1 + (ply >> 1), position: ply,
            intent: { type: 'place', row: 7 + (ply % 2), col: 3 + (ply >> 1) },
          }).then(ack => { latencies.push(performance.now() - t); return ack })
          const [ack, sync] = await Promise.all([sent, received])
          expect(ack).toEqual({ ok: true })
          largestSync = Math.max(largestSync, Buffer.byteLength(JSON.stringify(sync)))
          const other = await sender.wait(s => s.room?.record.commands.length === ply + 1)
          expect(sync.room!.record).toEqual(other.room!.record)
          if (ply === 8) {
            expect(sync.room!.result).toEqual({ winner: 'first', reason: 'five' })
            expect(sync.room!.result).toEqual(other.room!.result)
          }
        }))
        if (ply === 1) await Promise.all(games.map(async game => {
          game.b.socket.disconnect()
          await game.a.wait(s => s.room?.status === 'paused')
          const t = performance.now()
          game.b = await client(game.b.ticket)
          const back = await game.b.wait(s => s.room?.status === 'playing')
          reconnects.push(performance.now() - t)
          expect(back.room).toMatchObject({ roomId: game.roomId, seq: 1 })
          expect(back.room!.record.commands).toHaveLength(2)
        }))
      }
      if (spectator) {
        const final = await spectator.wait(s => s.room?.status === 'finished')
        expect(final.room?.record.commands).toHaveLength(9)
        expect(final.room?.result).toEqual({ winner: 'first', reason: 'five' })
      }
    } finally { delays.disable() }
    const elapsed = performance.now() - start
    const used = process.cpuUsage(cpu)
    const round = (v: number) => Number(v.toFixed(2))
    function stats(samples: number[]) {
      samples.sort((a, b) => a - b)
      const percentile = (p: number) => round(samples[Math.ceil(p * samples.length) - 1]!)
      return { n: samples.length, mean: round(samples.reduce((x, y) => x + y, 0) / samples.length),
        p95: percentile(.95), p99: percentile(.99) }
    }
    let saved = 0
    if (db) {
      const ids = games.map(g => g.roomId)
      await vi.waitFor(async () => {
        const [row] = await db.query<{total: number}>(`SELECT COUNT(*) AS total FROM dbo.matches
          WHERE id IN (${ids.map(() => '?').join(',')}) AND winnerId=firstPlayerId AND endReason='five'
          AND firstEloDelta=0 AND secondEloDelta=0`, ...ids)
        saved = row!.total
        expect(saved).toBe(ids.length)
      }, { timeout: 15000, interval: 100 })
    }
    console.log(JSON.stringify({ count, storage: db ? 'sql' : 'memory', saved, ack: stats(latencies), sync: stats(deliveries), reconnect: stats(reconnects),
      largestSync, elapsedMs: round(elapsed), cpuMs: round((used.user + used.system) / 1000),
      rssMiB: round(process.memoryUsage().rss / 1048576), eventLoopP95Ms: round(delays.percentile(95) / 1e6) }))
  }, 60_000)
}

describe('real-time server', () => {
  it('accepts only local HTTPS tunnel traffic for its configured hostname and counts clients separately', async () => {
    const publicUrl = 'https://caro.example.com'
    const app = await gameServer({
      repository: memoryRepository(), queue: await openQueue(undefined), publicUrl, cloudflare: true,
    })
    cleanup.push(() => app.close())
    const query = (changes: Record<string, string>, remoteAddress = '127.0.0.1') => app.inject({
      url: '/api/caro/health', remoteAddress, headers: {
        host: 'caro.example.com', 'x-forwarded-proto': 'https', 'cf-connecting-ip': '192.0.2.9', ...changes,
      },
    })
    expect((await query({}, '192.0.2.8')).statusCode).toBe(403)
    expect((await query({ host: 'other.example.com' })).statusCode).toBe(403)
    expect((await query({ 'x-forwarded-proto': 'http' })).statusCode).toBe(403)
    expect((await query({ 'cf-connecting-ip': 'not-an-ip' })).statusCode).toBe(403)
    const first = await query({})
    expect(first.json()).toMatchObject({ publicUrl, online: true })
    expect(first.headers['cache-control']).toContain('no-store')
    expect(first.headers['x-ratelimit-remaining']).toBe('119')
    expect((await query({ 'x-forwarded-for': '192.0.2.2' })).headers['x-ratelimit-remaining']).toBe('118')
    expect((await query({ 'cf-connecting-ip': '2001:db8::1' })).headers['x-ratelimit-remaining']).toBe('119')
  })

  it('rejects tunnel startup without an HTTPS public address', async () => {
    await expect(gameServer({
      repository: memoryRepository(), queue: await openQueue(undefined), cloudflare: true, publicUrl: 'http://localhost',
    })).rejects.toThrow('HTTPS')
  })

  it('gives the web bundle its own request budget without spending the API allowance', async () => {
    const app = await gameServer({
      repository: memoryRepository(),
      queue: await openQueue(undefined),
      assetRoot: import.meta.dirname,
    })
    cleanup.push(() => app.close())

    const health = await app.inject('/api/caro/health')
    const asset = await app.inject('/realtime.test.ts')
    const leaderboard = await app.inject('/api/caro/leaderboard')
    expect([health.statusCode, asset.statusCode, leaderboard.statusCode]).toEqual([200, 200, 200])
    expect(health.headers['x-ratelimit-remaining']).toBe('119')
    expect(asset.headers['x-ratelimit-limit']).toBe('600')
    expect(leaderboard.headers['x-ratelimit-remaining']).toBe('118')
  })

  it('rejects anonymous access to guest signup and server-side AI', async () => {
    const { app } = await host()
    for (const path of ['/api/caro/guest', '/api/caro/neural-move']) {
      const result = await app.inject({ method: 'POST', url: path, payload: {} })
      expect(result.statusCode).toBe(401)
      expect(result.json()).toEqual({ error: 'session-required' })
    }
  })

  it('publishes a configured room origin independently of the incoming host', async () => {
    expect(publicServerOrigin(undefined)).toBeUndefined()
    for (const bad of ['ftp://host', 'https://name:secret@host', 'https://host/path', 'https://host/?x', 'https://host/#room']) {
      expect(() => publicServerOrigin(bad)).toThrow('CARO_PUBLIC_URL')
    }
    const publicUrl = publicServerOrigin('http://192.168.1.20:4190/')
    const { app } = await host(publicUrl)
    const health = await app.inject({ url: '/api/caro/health', headers: { host: '10.0.2.2:4190' } })
    expect(health.json()).toMatchObject({ publicUrl: 'http://192.168.1.20:4190' })
  })

  it('accepts native API preflights without exposing cookie credentials', async () => {
    const { app } = await host()
    for (const origin of ['https://localhost', 'capacitor://localhost']) {
      const preflight = await app.inject({ method: 'OPTIONS', url: '/api/caro/auth/login', headers: {
        origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type,x-caro-session',
      } })
      expect(preflight.statusCode).toBe(204)
      expect(preflight.headers['access-control-allow-origin']).toBe(origin)
      expect(preflight.headers['access-control-allow-headers']).toContain('Authorization')
      expect(preflight.headers['access-control-allow-credentials']).toBeUndefined()
      const health = await app.inject({ url: '/api/caro/health', headers: { origin } })
      expect(health.headers['access-control-allow-origin']).toBe(origin)
      expect(health.json()).toMatchObject({ online: true, accounts: false })
    }
    const denied = await app.inject({ url: '/api/caro/health', headers: { origin: 'https://localhost.example' } })
    expect(denied.statusCode).toBe(403)
    expect(denied.headers['access-control-allow-origin']).toBeUndefined()
  })

  it('protects private rooms, checks turns/sequence, broadcasts chat and supports spectators', async () => {
    const { client, elapse } = await host()
    const [first, second, watcher] = await Promise.all([client(), client(), client()])
    expect(await first.send({ type: 'create', config, password: 'friends', spectators: true })).toEqual({ ok: true })
    const waiting = (await first.wait((state) => state.room?.status === 'waiting')).room!
    const code = waiting.code
    const greeting = { type: 'chat', roomId: waiting.roomId, message: { kind: 'text', text: 'Chào bạn!' } } as const
    expect(await first.send(greeting)).toMatchObject({ error: 'waiting' })
    expect(await second.send({ type: 'join', code, password: 'wrong', role: 'player' })).toMatchObject({ error: 'bad-password' })
    expect(await second.send({ type: 'join', code, password: 'friends', role: 'player' })).toEqual({ ok: true })
    expect(await watcher.send({ type: 'join', code, password: 'friends', role: 'spectator' })).toEqual({ ok: true })
    const intent = { type: 'place', row: 7, col: 7 } as const
    const action = { type: 'move', seqId: 1, roomId: waiting.roomId, intent } as const
    expect(await watcher.send(action)).toMatchObject({ error: 'spectator' })
    expect(await second.send(action)).toMatchObject({ error: 'wrong-turn' })
    expect(await first.send({ ...action, seqId: 2 })).toMatchObject({ error: 'sequence-gap' })
    expect(await first.send(action)).toEqual({ ok: true })
    expect(await first.send({ ...action, intent: { ...intent, row: 8 } })).toEqual({ ok: true })
    const seen = (await watcher.wait((state) => state.room?.record.commands.length === 1)).room!
    expect(seen.record.commands[0]).toMatchObject({ actor: 'first', row: 7, col: 7 })
    expect(seen.spectators).toBe(1)
    expect(await watcher.send(greeting)).toMatchObject({ error: 'spectator' })
    expect(await first.send({ type: 'chat', roomId: waiting.roomId, message: { kind: 'text', text: 'chào, fuck' } })).toEqual({ ok: true })
    expect(await first.send({ type: 'chat', roomId: waiting.roomId, message: { kind: 'emote', emote: 'wave' } })).toMatchObject({ error: 'chat-rate' })
    await second.wait((state) => state.room?.chat[0]?.message.kind === 'text' && state.room.chat[0].message.text === 'chào, ***')
    elapse(1000)
    expect(await first.send({ type: 'chat', roomId: waiting.roomId, message: { kind: 'emote', emote: 'wave' } })).toEqual({ ok: true })
    elapse(1000)
    const text = Array.from({ length: 66 }, () => 'đụ').join(' ')
    expect(await first.send({ type: 'chat', roomId: waiting.roomId, message: { kind: 'text', text } })).toEqual({ ok: true })
    const filtered = (await second.wait((state) => state.room?.chat.length === 3)).room!.chat[2]!.message
    expect(filtered).toEqual({ kind: 'text', text: Array.from({ length: 50 }, () => '***').join(' ') })
    expect(await second.send(greeting)).toEqual({ ok: true })
    const reply = (await first.wait(state => state.room?.chat.length === 4)).room!
    expect(reply.chat.at(-1)).toMatchObject({ sender: reply.players.second!.profile.username, message: greeting.message })
    expect((await watcher.wait(state => state.room?.revision === reply.revision)).room?.chat).toEqual([])
  })

  it('keeps each guess private until the next placement and rejects stale guesses', async () => {
    const { client } = await host()
    const [first, second, watcher, other] = await Promise.all([client(), client(), client(), client()])
    await first.send({ type: 'create', config, password: '', spectators: true })
    const { code, roomId } = (await first.wait(state => state.room?.status === 'waiting')).room!
    await second.send({ type: 'join', code, password: '', role: 'player' })
    for (const spectator of [watcher, other]) {
      await spectator.send({ type:'join', code, password:'', role:'spectator' })
    }
    const cell = { row: 7, col: 7 }
    const prediction = { type:'guess', roomId, position:0, cell } as const
    expect(await first.send(prediction)).toMatchObject({ error:'guess-spectator' })
    expect(await watcher.send(prediction)).toEqual({ ok:true })
    expect((await watcher.wait(state => !!state.room?.guess)).room?.guess).toEqual(cell)
    expect(await watcher.send(prediction)).toMatchObject({ error:'guess-locked' })
    expect(await other.send({ ...prediction, cell:{ row:6, col:6 } })).toEqual({ ok:true })
    expect((await other.wait(state => !!state.room?.guess)).room).toMatchObject({ guess:{ row:6, col:6 }, guessResult:null })
    expect((await first.wait(state => state.room?.spectators === 2)).room).toMatchObject({ guess:null, guessResult:null })
    await first.send({ type:'move', roomId, seqId:1, position:0, intent:{ type:'place', ...cell } })
    for (const player of [first, second, watcher, other]) {
      expect((await player.wait(state => !!state.room?.guessResult)).room).toMatchObject({
        guess:null, guessResult:{ move:cell, total:2, correct:1, votes:[{ ...cell, count:1 }, { row:6, col:6, count:1 }] },
      })
    }
    expect(await watcher.send(prediction)).toMatchObject({ error:'stale-position' })
    expect(await watcher.send({ ...prediction, position:1 })).toMatchObject({ error:'occupied' })
  })

  it('freezes server time on disconnect and resumes with the same token, moves and sequence', async () => {
    const { client, elapse } = await host()
    const [first, second] = await Promise.all([client(), client()])
    await first.send({ type: 'create', config, password: '', spectators: false })
    const waiting = (await first.wait((state) => state.room?.status === 'waiting')).room!
    await second.send({ type: 'join', code: waiting.code, password: '', role: 'player' })
    await first.wait((state) => state.room?.status === 'playing')
    const action = { type: 'move', roomId: waiting.roomId, seqId: 1, intent: { type: 'place', row: 7, col: 7 } } as const
    elapse(2000)
    await first.send(action)
    elapse(3000)
    second.socket.disconnect()
    const pause = (await first.wait((state) => state.room?.status === 'paused')).room!
    expect(pause.remaining).toEqual({ first: 28_000, second: 27_000 })
    expect(pause.reconnectUntil! - pause.serverAt).toBe(60_000)
    elapse(36_000)
    const resumed = await client(second.ticket)
    const restored = (await resumed.wait((state) => state.room?.status === 'playing')).room!
    expect(restored.remaining).toEqual(pause.remaining)
    expect(restored.record.commands).toHaveLength(1)
    expect(await resumed.send({ ...action, intent: { ...action.intent, row: 8 } })).toEqual({ ok: true })
    await first.wait((state) => state.room?.record.commands.length === 2)
    first.socket.disconnect()
    const paused = (await resumed.wait((state) => state.room?.status === 'paused')).room!
    expect(paused.reconnectUntil! - paused.serverAt).toBe(60_000)
    elapse(60_000)
    const done = (await resumed.wait((state) => state.room?.status === 'finished')).room!
    expect(done.result).toEqual({ winner: 'second', reason: 'disconnect' })
    const tooLate = await client(first.ticket)
    expect((await tooLate.wait(() => true)).room?.result).toEqual(done.result)
  })

  it('ignores stale messages and never treats leaving a waiting room as a resignation', async () => {
    const { client } = await host()
    const [a, b] = await Promise.all([client(), client()])
    const otherTab = await client(a.ticket)
    const create = { type: 'create', config, password: '', spectators: true } as const
    await a.send(create)
    const old = (await a.wait(s => !!s.room)).room!
    expect(await a.send({ type: 'leave', roomId: old.roomId })).toEqual({ ok: true })
    await a.send(create)
    const next = (await a.wait(s => !!s.room && s.room.roomId !== old.roomId)).room!
    await b.send({ type: 'join', code: next.code, password: '', role: 'player' })
    await otherTab.wait(s => s.room?.status === 'playing')
    expect(await otherTab.send({ type: 'leave', roomId: old.roomId })).toMatchObject({ error: 'not-in-room' })
    expect(await otherTab.send({ type: 'chat', roomId: old.roomId, message: { kind: 'text', text: 'old' } }))
      .toMatchObject({ error: 'not-in-room' })
    expect(await otherTab.send({ type: 'leave', roomId: next.roomId })).toMatchObject({ error: 'resign-required' })
    expect(await a.send({ type: 'move', roomId: next.roomId, seqId: 1, intent: { type: 'resign' } })).toEqual({ ok: true })
    const final = (await b.wait(s => s.room?.status === 'finished')).room!
    expect(final.result).toEqual({ reason: 'resign', winner: 'second' })
    expect(final.chat).toEqual([])
    expect(await a.send({ type: 'leave', roomId: next.roomId })).toEqual({ ok: true })
    await b.wait(s => s.room?.players.first.connected === false)
    expect(await a.send({ type: 'join', code: next.code, password: '', role: 'spectator' }))
      .toMatchObject({ error: 'room-full' })
  })

  it('requires fresh mutual consent and rotates seats in a new private game with the same password', async () => {
    const { client } = await host()
    const [a, b, watcher] = await Promise.all([client(), client(), client()])
    const password = 'Private'
    await a.send({ type: 'create', config, password, spectators: true })
    const { roomId, code } = (await a.wait(s => !!s.room)).room!
    await b.send({ type: 'join', code, role: 'player', password })
    await watcher.send({ type: 'join', code, role: 'spectator', password })
    await a.send({ type: 'move', roomId, seqId: 1, intent: { type: 'resign' } })
    const offer = { type: 'rematch', roomId, offer: null, action: 'offer' } as const
    expect((await watcher.send(offer)).ok).toBe(false)
    expect((await a.send(offer)).ok).toBe(true)
    const first = (await b.wait(s => !!s.room?.rematch)).room!.rematch!.id
    await b.send({ ...offer, offer: first, action: 'cancel' })
    await a.send(offer)
    const second = (await b.wait(s => !!s.room?.rematch && s.room.rematch.id !== first)).room!.rematch!.id
    const accept = { ...offer, action: 'accept', offer: second } as const
    expect((await b.send({ ...accept, offer: first })).ok).toBe(false)
    expect((await a.send(accept)).ok).toBe(false)
    expect((await b.send(accept)).ok).toBe(true)
    expect((await b.send(accept)).ok).toBe(false)
    const next = (await a.wait(s => s.room?.status === 'playing')).room!
    expect(next).toMatchObject({ role: 'second', code, seq: 0, chat: [], record: { commands: [] } })
    expect(next.roomId).not.toBe(roomId)
    await watcher.wait(s => s.room?.roomId === next.roomId && s.room.role === 'spectator')
    const other = await client()
    expect(await other.send({ type: 'join', code, role: 'spectator', password: '' })).toMatchObject({ error: 'bad-password' })
  })

  it('publishes profile changes to opponents while another tab stays open', async () => {
    const { client } = await host()
    const [a, b] = await Promise.all([client(), client()])
    await a.send({ type: 'create', config, password: '', spectators: true })
    const room = (await a.wait(s => !!s.room)).room!
    await b.send({ type: 'join', code: room.code, password: '', role: 'player' })
    sessions.set(tokenDigest(a.ticket), { ...room.players.first.profile, username: 'Renamed' })
    await client(a.ticket)
    await b.wait(s => s.room?.players.first.profile.username === 'Renamed')
  })

  it('matches equal ratings, settles Elo once and exposes a leaderboard', async () => {
    const { app, client } = await host()
    const [first, second] = await Promise.all([client(), client()])
    await first.send({ type: 'queue', enabled: true })
    await first.wait((state) => state.queued)
    await second.send({ type: 'queue', enabled: true })
    const a = (await first.wait((state) => state.room?.mode === 'ranked')).room!
    const b = (await second.wait((state) => state.room?.mode === 'ranked')).room!
    expect(a.roomId).toBe(b.roomId)
    expect(a.role).not.toBe(b.role)
    const action = { type: 'move', roomId: b.roomId, seqId: 1, intent: { type: 'resign' } } as const
    await second.send(action)
    const winner = await first.wait((state) => state.room?.status === 'finished' && state.profile.eloRating === 1216)
    await second.wait((state) => state.profile.eloRating === 1184)
    await second.send(action)
    const board = leaderboardSchema.parse((await app.inject({ url: '/api/caro/leaderboard' })).json())
    expect(board.map((guest) => guest.eloRating)).toEqual([1216, 1184])
    expect(board[0]?.id).toBe(winner.profile.id)
  })

  it('reports aggregate counts without counting multiple tabs as players', async () => {
    const { client } = await host()
    const [a, b] = await Promise.all([client(), client()])
    await client(a.ticket)
    const stats = async () => networkStatsSchema.parse(await a.socket.timeout(3000).emitWithAck('caro:ping'))
    await a.send({ type: 'queue', enabled: true })
    expect(await stats()).toEqual({ players: 2, matches: 0, queued: 1 })
    await b.send({ type: 'queue', enabled: true })
    await a.wait(s => s.room?.status === 'playing')
    expect(await stats()).toEqual({ players: 2, matches: 1, queued: 0 })
    b.socket.disconnect()
    await a.wait(s => s.room?.status === 'paused')
    expect(await stats()).toEqual({ players: 1, matches: 1, queued: 0 })
  })

  it('refreshes the requesting socket on foreground while retaining its queue entry', async () => {
    const { client } = await host()
    const first = await client()
    await first.send({ type: 'queue', enabled: true })
    const queued = await first.wait(state => state.queued)
    const sync = new Promise<OnlineSync>(resolve => first.socket.once('caro:sync', resolve))
    await first.socket.timeout(3000).emitWithAck('caro:resync')
    expect(await sync).toEqual(queued)
    const opponent = await client()
    await opponent.send({ type: 'queue', enabled: true })
    await first.wait(state => state.room?.mode === 'ranked')
  })

  it('rejects an opening command from before a timeout-generated move by the same player', async () => {
    const { client, elapse } = await host()
    const [first, second] = await Promise.all([client(), client()])
    await first.send({ type: 'create', password: '', spectators: false, config: {
      ...config, rules: { kind: 'swap2' },
      clock: { kind: 'per-turn', durationMs: 100, onTimeout: 'random-move' },
    } })
    const waiting = (await first.wait((state) => state.room?.status === 'waiting')).room!
    await second.send({ type: 'join', code: waiting.code, password: '', role: 'player' })
    await first.wait((state) => state.room?.status === 'playing')
    elapse(100)
    const action = { type: 'move', seqId: 1, position: 0, roomId: waiting.roomId, intent: { type: 'place', row: 7, col: 7 } } as const
    expect(await first.send(action)).toMatchObject({ ok: false, error: 'stale-position' })
    const advanced = (await first.wait((state) => state.room?.record.commands.length === 1)).room!
    const game = replay(advanced.record)
    expect(game.turn?.seat).toBe('first')
    expect(advanced.seq).toBe(0)
    const row = game.board.stoneAt(0, 0) ? 1 : 0
    expect(await first.send({ ...action, position: 1, intent: { type: 'place', row, col: 0 } })).toEqual({ ok: true })
    await second.wait((state) => state.room?.record.commands.length === 2)
  })

  it.each(['sweep', 'shutdown'])('blocks stale Elo and retries on %s after a failed write', async (retry) => {
    const repo = memoryRepository()
    const queue = await openQueue(undefined)
    const finish = vi.spyOn(repo, 'finish').mockRejectedValueOnce(new Error('temporary outage'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    let at = 100
    const lobby = new Lobby(repo, queue, () => at)
    const attach = async (username: string) => {
      const profile = { id: randomUUID(), username, eloRating: 1200, wins: 0, losses: 0, draws: 0 }
      await repo.create(profile, profile.id)
      const messages: OnlineSync[] = []
      const player = lobby.attach(profile, message => messages.push(message))
      await player.perform({ type: 'queue', enabled: true })
      return { player, messages }
    }
    try {
      const a = await attach('First')
      await attach('Second')
      await lobby.match()
      const roomId = a.messages.at(-1)!.room!.roomId
      await a.player.perform({ type: 'move', roomId, seqId: 1, intent: { type: 'resign' } })
      await a.player.perform({ type: 'leave', roomId })
      const queueAgain = () => a.player.perform({ type: 'queue', enabled: true })
      expect(await queueAgain()).toMatchObject({ error: 'rating-pending' })
      expect(finish).toHaveBeenCalledTimes(1)
      if (retry === 'sweep') {
        at += 5000
        lobby.sweep(at)
        expect(await queueAgain()).toEqual({ ok: true })
      }
      await lobby.close()
      expect(finish).toHaveBeenCalledTimes(2)
      expect(a.messages.at(-1)!.profile).toMatchObject({ eloRating: 1184, losses: 1 })
      expect(log).toHaveBeenCalledTimes(1)
    } finally {
      log.mockRestore()
      await queue.close()
    }
  })

  it('restores evicted queue entries without resetting the five-second Elo window', async () => {
    const repo = memoryRepository()
    const index = await openQueue(undefined)
    let snapshots = 0
    let at = 100
    const lobby = new Lobby(repo, {
      ...index, async snapshot() { snapshots += 1; return index.snapshot() },
    }, () => at)
    const make = async (eloRating: number) => {
      const id = randomUUID()
      const guest: Guest = { id, username: String(eloRating), eloRating, wins: 0, losses: 0, draws: 0 }
      await repo.create(guest, id)
      const messages: OnlineSync[] = []
      const player = lobby.attach(guest, (message) => messages.push(message))
      await player.perform({ type: 'queue', enabled: true })
      return messages
    }
    const first = await make(1200)
    const second = await make(1330)
    await lobby.match()
    expect(first.at(-1)?.queued).toBe(true)
    const id = first.at(-1)!.profile.id
    await index.remove(id)
    at += 4999
    await lobby.match()
    expect(await index.snapshot()).toContain(id)
    expect(second.at(-1)?.room).toBeNull()
    at += 1
    await lobby.match()
    expect(first.at(-1)?.room?.mode).toBe('ranked')
    expect(second.at(-1)?.room?.roomId).toBe(first.at(-1)?.room?.roomId)
    expect(snapshots).toBe(3)
    await lobby.close()
    await index.close()
  })
})
