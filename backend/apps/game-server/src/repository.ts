import type { Database } from './database.js'
import { eloDelta } from '@caro/shared-types'
import type { GameRecord, Seat } from '@caro/shared-types'
import type { Guest, RoomResult } from '@caro/shared-types/online'

export interface FinishedMatch {
  readonly id: string
  readonly code: string
  readonly mode: 'private' | 'ranked'
  readonly first: string
  readonly second: string
  readonly record: GameRecord
  readonly result: RoomResult
  readonly endedAt: number
}

export interface Repository {
  readonly database?: Database
  create(guest: Guest, tokenHash: string): Promise<void>
  verify(tokenHash: string): Promise<Guest | null>
  get(id: string): Promise<Guest | null>
  leaderboard(): Promise<readonly Guest[]>
  finish(match: FinishedMatch): Promise<readonly Guest[]>
  close(): Promise<void>
}

function updated(guest: Guest, opponent: Guest, seat: Seat, match: FinishedMatch): Guest {
  if (match.mode !== 'ranked' || match.result.reason === 'abandoned') return guest
  const score = match.result.winner === null ? .5 : match.result.winner === seat ? 1 : 0
  return {
    ...guest, eloRating: guest.eloRating + eloDelta(guest.eloRating, opponent.eloRating, score),
    wins: guest.wins + Number(score === 1), losses: guest.losses + Number(score === 0),
    draws: guest.draws + Number(score === .5),
  }
}

export function memoryRepository(): Repository {
  const users = new Map<string, Guest>()
  const tokens = new Map<string, string>()
  const finished = new Set<string>()
  return {
    async create(guest, tokenHash) {
      if (users.size >= 10_000) throw new Error('Guest capacity exceeded')
      users.set(guest.id, guest)
      tokens.set(tokenHash, guest.id)
    },
    async verify(tokenHash) { return users.get(tokens.get(tokenHash) ?? '') ?? null },
    async get(id) { return users.get(id) ?? null },
    async leaderboard() {
      return [...users.values()].filter((guest) => guest.wins + guest.losses + guest.draws > 0)
        .sort((a, b) => b.eloRating - a.eloRating || a.username.localeCompare(b.username)).slice(0, 20)
    },
    async finish(match) {
      const first = users.get(match.first)
      const second = users.get(match.second)
      if (!first || !second) throw new Error('Unknown participant')
      if (finished.has(match.id)) return [first, second]
      const updatedFirst = updated(first, second, 'first', match)
      const updatedSecond = updated(second, first, 'second', match)
      users.set(first.id, updatedFirst)
      users.set(second.id, updatedSecond)
      finished.add(match.id)
      return [updatedFirst, updatedSecond]
    },
    async close() {},
  }
}


const columns = 'LOWER(CONVERT(char(36),id)) AS id, username, eloRating, wins, losses, draws'

export async function openRepository(databaseUrl: string | undefined): Promise<Repository> {
  if (!databaseUrl) return memoryRepository()
  const { Database } = await import('./database.js')
  const db = new Database(databaseUrl)
  await db.query('SELECT TOP (0) id FROM dbo.users')
  return {
    database: db,
    async create(guest, tokenHash) {
      await db.query('INSERT INTO dbo.users (id,username,tokenHash,eloRating,wins,losses,draws) VALUES (?,?,?,?,?,?,?)',
        guest.id, guest.username, tokenHash, guest.eloRating, guest.wins, guest.losses, guest.draws)
    },
    async verify(hash) { return (await db.query<Guest>('SELECT ' + columns + ' FROM dbo.users WHERE tokenHash=? AND isGuest=1', hash))[0] ?? null },
    async get(id) { return (await db.query<Guest>('SELECT ' + columns + ' FROM dbo.users WHERE id=?', id))[0] ?? null },
    async leaderboard() {
      return db.query<Guest>('SELECT TOP (20) ' + columns + ' FROM dbo.users WHERE wins+losses+draws>0 ORDER BY eloRating DESC,username')
    },
    async finish(match) {
      return db.transaction(async query => {
        const saved = await query('SELECT id FROM dbo.matches WITH (UPDLOCK,HOLDLOCK) WHERE id=?', match.id)
        const users = await query<Guest>('SELECT ' + columns + ' FROM dbo.users WITH (UPDLOCK) WHERE id IN (?,?)', match.first, match.second)
        const first = users.find(user => user.id === match.first.toLowerCase())
        const second = users.find(user => user.id === match.second.toLowerCase())
        if (!first || !second) throw new Error('Unknown participant')
        if (saved.length) return [first, second]
        const a = updated(first, second, 'first', match)
        const b = updated(second, first, 'second', match)
        const winner = match.result.winner === 'first' ? first.id : match.result.winner === 'second' ? second.id : ''
        await query(`INSERT INTO dbo.matches (id,roomCode,mode,ruleSet,boardSize,firstPlayerId,secondPlayerId,winnerId,
          endReason,record,firstEloDelta,secondEloDelta,startedAt,endedAt) VALUES (?,?,?,?,?,?,?,NULLIF(?,''),?,?,?,?,?,?)`,
          match.id, match.code, match.mode, match.record.config.rules.kind, match.record.config.board.size, first.id,
          second.id, winner, match.result.reason, JSON.stringify(match.record), a.eloRating-first.eloRating,
          b.eloRating-second.eloRating, new Date(match.record.startedAt), new Date(match.endedAt))
        if (match.mode === 'ranked' && match.result.reason !== 'abandoned') {
          for (const player of [a,b]) await query('UPDATE dbo.users SET eloRating=?,wins=?,losses=?,draws=? WHERE id=?',
            player.eloRating, player.wins, player.losses, player.draws, player.id)
        }
        return [a,b]
      })
    },
    async close() {},
  }
}
