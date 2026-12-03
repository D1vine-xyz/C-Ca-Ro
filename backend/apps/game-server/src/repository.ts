import { PrismaClient } from '../generated/client/index.js'
import type { Prisma } from '../generated/client/index.js'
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
  create(guest: Guest, tokenHash: string): Promise<void>
  verify(tokenHash: string): Promise<Guest | null>
  get(id: string): Promise<Guest | null>
  leaderboard(): Promise<readonly Guest[]>
  finish(match: FinishedMatch): Promise<readonly Guest[]>
  close(): Promise<void>
}

function profile(user: Guest): Guest {
  const { id, username, eloRating, wins, losses, draws } = user
  return { id, username, eloRating, wins, losses, draws }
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

export async function openRepository(databaseUrl: string | undefined): Promise<Repository> {
  if (!databaseUrl) return memoryRepository()
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl })
  await prisma.$connect()
  try {
    await prisma.user.count()
  } catch (error) {
    await prisma.$disconnect()
    throw error
  }
  return {
    async create(guest, tokenHash) { await prisma.user.create({ data: { ...guest, tokenHash } }) },
    async verify(tokenHash) {
      const user = await prisma.user.findUnique({ where: { tokenHash } })
      return user && profile(user)
    },
    async get(id) {
      const user = await prisma.user.findUnique({ where: { id } })
      return user && profile(user)
    },
    async leaderboard() {
      const users = await prisma.user.findMany({
        where: { OR: [{ wins: { gt: 0 } }, { losses: { gt: 0 } }, { draws: { gt: 0 } }] },
        orderBy: [{ eloRating: 'desc' }, { username: 'asc' }], take: 20,
      })
      return users.map(profile)
    },
    finish(match) {
      return prisma.$transaction(async (tx) => {
        const first = profile(await tx.user.findUniqueOrThrow({ where: { id: match.first } }))
        const second = profile(await tx.user.findUniqueOrThrow({ where: { id: match.second } }))
        if (await tx.match.findUnique({ where: { id: match.id } })) return [first, second]
        const updatedFirst = updated(first, second, 'first', match)
        const updatedSecond = updated(second, first, 'second', match)
        await tx.match.create({
          data: {
            id: match.id, roomCode: match.code, mode: match.mode,
            ruleSet: match.record.config.rules.kind, boardSize: match.record.config.board.size,
            firstPlayerId: first.id, secondPlayerId: second.id,
            winnerId: match.result.winner === 'first' ? first.id : match.result.winner === 'second' ? second.id : null,
            endReason: match.result.reason,
            record: JSON.parse(JSON.stringify(match.record)) as Prisma.InputJsonValue,
            firstEloDelta: updatedFirst.eloRating - first.eloRating,
            secondEloDelta: updatedSecond.eloRating - second.eloRating,
            startedAt: new Date(match.record.startedAt), endedAt: new Date(match.endedAt),
          },
        })
        if (match.mode === 'ranked' && match.result.reason !== 'abandoned') {
          for (const { id, eloRating, wins, losses, draws } of [updatedFirst, updatedSecond]) {
            await tx.user.update({ where: { id }, data: { eloRating, wins, losses, draws } })
          }
        }
        return [updatedFirst, updatedSecond]
      })
    },
    async close() { await prisma.$disconnect() },
  }
}
