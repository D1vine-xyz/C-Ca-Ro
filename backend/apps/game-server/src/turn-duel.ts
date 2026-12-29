import { randomUUID } from 'node:crypto'
import { Worker } from 'node:worker_threads'
import type { FastifyInstance } from 'fastify'
import type { Point } from '@caro/game-core'
import type { GameRecord } from '@caro/shared-types'
import { turnDuelCommandSchema, turnDuelStateSchema } from '@caro/shared-types/online'
import { accountSession, sessionHash } from './accounts.js'
import type { Database } from './database.js'
import { matchRecord } from './history.js'
import type { Lobby } from './lobby.js'
import type { PreparedTurn } from './turn-duel-worker.js'

type Player = { id: string; name: string; move: Point | null }
type Duel = {
  id: string
  matchId: string
  friendshipId: string
  sender: Player
  recipient: Player
  phase: 'pending' | 'playing' | 'revealed'
  deadline: number
  puzzle: PreparedTurn
}

async function friend(db: Database, me: string, friendshipId: string) {
  const [row] = await db.query<{ peer: string; username: string }>(`DECLARE @me uniqueidentifier = ?
    SELECT LOWER(CONVERT(char(36),u.id)) AS peer, u.username FROM dbo.friendships f
    JOIN dbo.users u ON u.id=CASE WHEN f.userA=@me THEN f.userB ELSE f.userA END
    WHERE f.id=? AND @me IN (f.userA,f.userB) AND f.acceptedAt IS NOT NULL`, me, friendshipId)
  return row
}

function prepare(record: GameRecord) {
  return new Promise<PreparedTurn | null>((resolve, reject) => {
    const worker = new Worker(new URL('../dist/turn-duel-worker.js', import.meta.url), { workerData: record })
    const timer = setTimeout(() => { void worker.terminate() }, 5000)
    worker.once('message', resolve)
    worker.once('error', reject)
    worker.once('exit', () => {
      clearTimeout(timer)
      reject(new Error('Turn analysis ended without a result'))
    })
  })
}

const key = (point: Point) => point.row + ',' + point.col

function view(duel: Duel, id: string) {
  const sent = duel.sender.id === id
  const mine = sent ? duel.sender.move : duel.recipient.move
  const peer = sent ? duel.recipient : duel.sender
  const other = duel.phase === 'revealed' ? peer.move : null
  return {
    id: duel.id, side: sent ? 'sent' : 'received', peer: peer.name, phase: duel.phase, deadline: duel.deadline,
    prefix: duel.phase === 'pending' ? null : duel.puzzle.prefix,
    locked: !!mine, mine, other,
    mineVerdict: duel.phase === 'revealed' && mine ? duel.puzzle.answers.get(key(mine)) : null,
    otherVerdict: other ? duel.puzzle.answers.get(key(other)) : null,
  }
}

export function turnDuelRoutes(app: FastifyInstance, db: Database | undefined, lobby: Lobby, clock: () => number, notify: (id: string) => void) {
  const path = '/api/caro/turn-duel'
  const byPlayer = new Map<string, Duel>()
  let analyzing = 0
  function publish(duel: Duel) {
    notify(duel.sender.id)
    notify(duel.recipient.id)
  }
  function remove(duel: Duel) {
    // A player can dismiss a result before their opponent and start another duel.
    for (const { id } of [duel.sender, duel.recipient]) {
      if (byPlayer.get(id) === duel) {
        byPlayer.delete(id)
        notify(id)
      }
    }
  }
  async function reveal(duel: Duel) {
    lobby.releaseTurnDuel(duel.sender.id, duel.recipient.id)
    duel.phase = 'revealed'
    duel.deadline = clock() + 120_000
    publish(duel)
    // Recording before reveal would expose the first player's verdict via achievements.
    if (!db) return
    for (const player of [duel.sender, duel.recipient]) {
      const verdict = player.move && duel.puzzle.answers.get(key(player.move))
      if (verdict !== 'blocked' && verdict !== 'win') continue
      try {
        await db.query(`DECLARE @me uniqueidentifier=?, @match uniqueidentifier=?
          INSERT dbo.solved_turn_duels(userId,matchId)
          SELECT @me,@match WHERE NOT EXISTS (
            SELECT 1 FROM dbo.solved_turn_duels WITH (UPDLOCK,HOLDLOCK) WHERE userId=@me AND matchId=@match
          )`, player.id, duel.matchId)
      } catch (err) {
        app.log.error({ err }, 'Could not save turn duel progress')
      }
    }
  }
  function prune() {
    const now = clock()
    for (const duel of new Set(byPlayer.values())) {
      if (now < duel.deadline) continue
      if (duel.phase === 'playing') void reveal(duel)
      else remove(duel)
    }
  }
  function available(id: string) {
    return !byPlayer.has(id) && lobby.presence(id) === 'available'
  }
  const timer = setInterval(prune, 500)
  timer.unref()
  app.addHook('onClose', async () => { clearInterval(timer); byPlayer.clear() })

  app.get(path, { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    const session = await accountSession(db, sessionHash(request.headers))
    if (!session) return reply.code(401).send({ error: 'session-required' })
    prune()
    const me = session.user.id
    const duel = byPlayer.get(me)
    return turnDuelStateSchema.parse({ serverAt: clock(), duel: duel ? view(duel, me) : null })
  })

  app.post(path, { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    const session = await accountSession(db, sessionHash(request.headers))
    if (!db || !session) return reply.code(401).send({ error: 'session-required' })
    const input = turnDuelCommandSchema.safeParse(request.body)
    if (!input.success) return reply.code(400).send({ error: 'invalid-input' })
    const command = input.data
    const me = session.user.id
    const conflict = (error: string) => reply.code(409).send({ error })
    prune()
    if (command.type === 'invite') {
      const row = await friend(db, me, command.friendshipId)
      if (!row) return reply.code(403).send({ error: 'friends-only' })
      if (!available(me) || !available(row.peer)) return conflict('unavailable')
      const record = await matchRecord(db, me, command.matchId)
      if (!record) return reply.code(404).send({ error: 'match-missing' })
      if (analyzing >= 2) return conflict('unavailable')
      let puzzle: PreparedTurn | null
      analyzing++
      try {
        puzzle = await prepare(record)
      } catch (err) {
        app.log.warn({ err }, 'Turn analysis failed')
        return reply.code(503).send({ error: 'unavailable' })
      } finally {
        analyzing--
      }
      if (!puzzle || puzzle.prefix.commands.length !== command.prefixLength) return conflict('invalid-position')
      if (!available(me) || !available(row.peer)) return conflict('unavailable')
      const duel: Duel = {
        id: randomUUID(), matchId: command.matchId, friendshipId: command.friendshipId, puzzle,
        sender: { id: me, name: session.user.username, move: null },
        recipient: { id: row.peer, name: row.username, move: null },
        phase: 'pending', deadline: clock() + 60_000,
      }
      byPlayer.set(me, duel)
      byPlayer.set(row.peer, duel)
      publish(duel)
      return { ok: true }
    }

    const duel = byPlayer.get(me)
    if (!duel || duel.id !== command.id) return conflict('expired')
    if (command.type === 'accept') {
      if (duel.recipient.id !== me) return reply.code(403).send({ error: 'recipient-only' })
      const row = await friend(db, me, duel.friendshipId)
      prune()
      if (byPlayer.get(me) !== duel || duel.phase !== 'pending') return conflict('expired')
      if (row?.peer !== duel.sender.id) {
        remove(duel)
        return reply.code(403).send({ error: 'friends-only' })
      }
      if (!lobby.reserveTurnDuel(duel.sender.id, me)) return conflict('unavailable')
      duel.phase = 'playing'
      duel.deadline = clock() + 45_000
      publish(duel)
    } else if (command.type === 'cancel') {
      if (duel.phase !== 'pending') return conflict('expired')
      remove(duel)
    } else if (command.type === 'dismiss') {
      if (duel.phase !== 'revealed') return conflict('expired')
      byPlayer.delete(me)
      notify(me)
    } else if (command.type === 'pick') {
      const actor = duel.sender.id === me ? duel.sender : duel.recipient
      if (actor.move) return key(actor.move) === key(command.move) ? { ok: true } : conflict('locked')
      if (duel.phase !== 'playing') return conflict('expired')
      if (!duel.puzzle.answers.has(key(command.move))) return conflict('invalid-move')
      actor.move = command.move
      if (duel.sender.move && duel.recipient.move) await reveal(duel)
      else notify(me)
    }
    return { ok: true }
  })
}
