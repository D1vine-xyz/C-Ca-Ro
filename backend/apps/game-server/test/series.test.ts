import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { onlineCommandSchema, onlineSyncSchema } from '@caro/shared-types/online'
import type { BestOf, OnlineConfig, OnlineSync } from '@caro/shared-types/online'
import { OnlineRoom } from '../src/room.js'
import { Lobby } from '../src/lobby.js'
import { memoryRepository } from '../src/repository.js'
import { openQueue } from '../src/queue.js'

const config: OnlineConfig = {
  board: { kind: 'fixed', size: 15 }, rules: { kind: 'freestyle' }, clock: { kind: 'unlimited' },
}
const guest = (username: string) => ({ id: randomUUID(), username, eloRating: 1200, wins: 0, losses: 0, draws: 0 })
const a = guest('Alice')
const b = guest('Bob')
const create = { type: 'create', config, password: '', spectators: true } as const

function start(bestOf: BestOf, mode: 'private' | 'ranked' = 'private') {
  const room = new OnlineRoom('ABC234', mode, a, config, 'test', true, 0, bestOf)
  expect(room.join(b, 'player', 0).ok).toBe(true)
  return room
}

it('rejects forged scores and unsupported formats, keeps BO1 and ranked single games', () => {
  expect(onlineCommandSchema.safeParse({ ...create, bestOf: 4 }).success).toBe(false)
  expect(onlineCommandSchema.safeParse({ ...create, bestOf: 3, series: { first: 2 } }).success).toBe(false)
  expect(start(1).snapshot('first', 0).series).toBeUndefined()
  expect(start(5, 'ranked').snapshot('first', 0).series).toBeUndefined()
})

it.each([3, 5] as const)('BO%i swaps seats, carries points through a draw, then resets after victory', async bestOf => {
  const repo = memoryRepository()
  const finish = vi.spyOn(repo, 'finish')
  const queue = await openQueue(undefined)
  const lobby = new Lobby(repo, queue, () => 1000)
  async function connect(profile: typeof a) {
    await repo.create(profile, profile.id)
    const messages: OnlineSync[] = []
    const link = lobby.attach(profile, state => messages.push(onlineSyncSchema.parse(state)))
    return { ...link, room: () => messages.at(-1)!.room! }
  }
  try {
    const host = await connect(a)
    const peer = await connect(b)
    await host.perform({ ...create, bestOf })
    const code = host.room().code
    await peer.perform({ type: 'join', code, role: 'player', password: '' })
    async function ready() {
      const roomId = host.room().roomId
      expect((await host.perform({ type: 'rematch', action: 'offer', roomId, offer: null })).ok).toBe(true)
      const offer = peer.room().rematch!.id
      const accept = { type: 'rematch', action: 'accept', roomId, offer } as const
      expect((await host.perform(accept)).ok).toBe(false)
      expect((await peer.perform(accept)).ok).toBe(true)
      expect((await peer.perform(accept)).ok).toBe(false)
      expect(host.room().roomId).not.toBe(roomId)
      expect(host.room()).toMatchObject({ code, seq: 0, status: 'playing', record: { commands: [] } })
    }
    const roomId = host.room().roomId
    await host.perform({ type: 'move', seqId: 1, roomId, intent: { type: 'offer-draw' } })
    await peer.perform({ type: 'move', seqId: 1, roomId, intent: { type: 'accept-draw' } })
    expect(peer.room()).toMatchObject({ result: { reason: 'agreement' }, series: { first: 0, second: 0 } })
    await ready()
    const target = Math.ceil(bestOf / 2)
    for (let i = 1; i <= target; i++) {
      const seat = i % 2 ? 'second' : 'first'
      expect(host.room().role).toBe(seat)
      const resign = { type: 'move', seqId: 1, roomId: peer.room().roomId, intent: { type: 'resign' } } as const
      await peer.perform(resign)
      await peer.perform(resign)
      expect(peer.room().series).toMatchObject({
        bestOf, round: i + 1, [seat]: i, winner: i === target ? seat : null, endedBy: i === target ? 'score' : null,
      })
      expect(host.room().series).toEqual(peer.room().series)
      await ready()
    }
    expect(peer.room().series).toMatchObject({ round: 1, first: 0, second: 0, winner: null })
    expect(finish).toHaveBeenCalledTimes(target + 1)
    expect((await repo.get(a.id))?.eloRating).toBe(1200)
  } finally {
    await lobby.close()
    await queue.close()
  }
})

it('resumes after a short break, clears ready state and handles a forfeit between games', () => {
  const room = start(3)
  room.move(a.id, 1, { type: 'resign' }, 1)
  room.rematch(a.id, 'offer', null, 2)
  room.transport(b.id, false, 3)
  room.transport(b.id, true, 50_003)
  const current = room.snapshot('first', 50_003)
  expect(current.rematch).toBeUndefined()
  expect(current.series).toMatchObject({ winner: null, second: 1 })
  room.exit(b.id, 50_004)
  expect(room.snapshot('first', 50_004).series).toMatchObject({ winner: 'first', endedBy: 'forfeit' })
  expect(room.completed()?.result.winner).toBe('second')
})

it.each([true, false])('expires dropped players after 60s, between games = %s', finished => {
  const room = start(5)
  if (finished) room.move(b.id, 1, { type: 'resign' }, 1)
  room.transport(a.id, false, 100)
  room.advance(60_099)
  expect(room.snapshot('second', 60_099).series?.winner).toBeNull()
  room.advance(60_100)
  expect(room.snapshot('second', 60_100).series).toMatchObject({ winner: 'second', endedBy: 'forfeit' })
})

it('abandons the series when both players are absent', () => {
  const room = start(5)
  room.transport(a.id, false, 10)
  room.transport(b.id, false, 11)
  room.advance(60_010)
  expect(room.snapshot('first', 60_010).series).toMatchObject({ winner: null, endedBy: 'abandoned' })
})
