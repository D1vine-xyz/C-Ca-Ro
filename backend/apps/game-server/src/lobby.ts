import { randomInt } from 'node:crypto'
import type { BestOf, Guest, OnlineAck, OnlineCommand, OnlineConfig, OnlineSync, PublicRoom } from '@caro/shared-types/online'
import { OnlineRoom, rejected } from './room.js'
import type { QueueIndex } from './queue.js'
import type { Repository } from './repository.js'

type Send = (message: OnlineSync) => void
interface Player {
  profile: Guest
  room: OnlineRoom | null
  readonly links: Set<Send>
  busy: boolean
}
interface QueueEntry { readonly player: Player; readonly at: number; readonly rating: number }

const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const ok = { ok: true } as const
const rankedConfig: OnlineConfig = {
  board: { kind: 'fixed', size: 15 },
  rules: { kind: 'caro-vietnamese', edgeBlocks: false, overline: false },
  clock: { kind: 'fischer', initialMs: 300_000, incrementMs: 3000 },
}
const range = (entry: QueueEntry, at: number): number => Math.min(800, 80 + Math.floor((at - entry.at) / 5000) * 60)

function lowerBound(entries: readonly QueueEntry[], rating: number): number {
  let low = 0
  let high = entries.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (entries[middle]!.rating < rating) low = middle + 1
    else high = middle
  }
  return low
}

export class Lobby {
  readonly #clients = new Map<string, Player>()
  readonly #rooms = new Map<string, OnlineRoom>()
  readonly #listed = new Map<string, { name: string; hostId: string; config: OnlineConfig; bestOf: BestOf }>()
  readonly #queue = new Map<string, QueueEntry>()
  readonly #settled = new Set<string>()
  readonly #saving = new Map<string, number>()
  readonly #pendingRatings = new Set<string>()
  readonly #turnPlayers = new Set<string>()
  #matching = false
  #settlements = Promise.resolve()

  constructor(private readonly repository: Repository, private readonly index: QueueIndex, private readonly clock: () => number) {}

  presence(id: string): 'available' | 'offline' | 'busy' {
    const player = this.#clients.get(id)
    if (!player?.links.size) return 'offline'
    return player.room || this.#queue.has(id) || player.busy || this.#turnPlayers.has(id) ? 'busy' : 'available'
  }

  friendPresence(id: string) {
    const state = this.presence(id)
    if (state !== 'busy') return state
    if (this.#queue.has(id)) return 'queued' as const
    const room = this.#clients.get(id)?.room
    if (room?.role(id) === 'spectator') return 'watching' as const
    if (room?.status === 'waiting') return 'waiting' as const
    if (room?.status === 'playing' || room?.status === 'paused' || this.#turnPlayers.has(id)) return 'playing' as const
    return state
  }

  reserveTurnDuel(first: string, second: string): boolean {
    if (first === second || this.presence(first) !== 'available' || this.presence(second) !== 'available') return false
    this.#turnPlayers.add(first)
    this.#turnPlayers.add(second)
    return true
  }

  releaseTurnDuel(first: string, second: string): void {
    this.#turnPlayers.delete(first)
    this.#turnPlayers.delete(second)
  }

  startDuel(from: string, to: string): boolean {
    if (from === to || this.presence(from) !== 'available' || this.presence(to) !== 'available') return false
    const first = this.#clients.get(from)!
    const second = this.#clients.get(to)!
    const room = this.newRoom(first, rankedConfig, '', false, 'private')
    if (!room) return false
    if (!room.join(second.profile, 'player', this.clock()).ok) {
      this.drop(room)
      return false
    }
    second.room = room
    this.publish(room)
    return true
  }

  stats() {
    let players = 0
    let matches = 0
    for (const client of this.#clients.values()) if (client.links.size) players++
    for (const room of this.#rooms.values()) if (room.status === 'playing' || room.status === 'paused') matches++
    return { players, matches, queued: this.#queue.size }
  }

  attach(profile: Guest, send: Send) {
    const id = profile.id
    const state: Player = this.#clients.get(id) ?? { profile, room: null, links: new Set(), busy: false }
    const renamed = state.profile.username !== profile.username
    if (renamed) {
      state.profile = profile
      state.room?.refresh(profile)
    }
    this.#clients.set(id, state)
    state.links.add(send)
    if (state.room && ((state.links.size === 1 && state.room.transport(id, true, this.clock())) || renamed)) {
      this.publish(state.room)
    } else this.sync(state, send)

    return {
      resync: () => {
        if (state.links.has(send)) this.sync(state, send)
      },
      perform: async (command: OnlineCommand): Promise<OnlineAck> => {
        if (!state.links.has(send)) return rejected('disconnected')
        if (state.busy || this.#turnPlayers.has(id)) return rejected('busy')
        state.busy = true
        try { return await this.perform(state, command) }
        finally { state.busy = false; this.release(state) }
      },
      disconnect: () => {
        state.links.delete(send)
        if (state.links.size > 0) return
        this.clearQueue(state)
        if (state.room?.role(id) === 'spectator') this.leave(state)
        else if (state.room && state.room.transport(id, false, this.clock())) this.publish(state.room)
        this.release(state)
      },
    }
  }

  publicRoomHost(code: string): string | null {
    const entry = this.#listed.get(code)
    const room = this.#rooms.get(code)
    if (!entry || !room || room.status === 'finished') return null
    const host = this.#clients.get(entry.hostId)
    return host?.room === room && host.links.size ? entry.hostId : null
  }

  publicRooms(): PublicRoom[] {
    const rooms: PublicRoom[] = []
    for (const [code, entry] of this.#listed) {
      const room = this.#rooms.get(code)
      if (!room || room.status === 'finished' || !this.publicRoomHost(code)) continue
      const host = this.#clients.get(entry.hostId)!.profile
      rooms.push({
        code, name: entry.name, host: host.username, elo: host.eloRating,
        config: entry.config, bestOf: entry.bestOf, status: room.status,
        spectators: room.spectators.size, watch: room.allowSpectators && room.spectators.size < 64,
      })
    }
    return rooms.reverse()
  }

  private release(player: Player): void {
    if (!player.links.size && !player.room && !player.busy && !this.#queue.has(player.profile.id)) {
      this.#clients.delete(player.profile.id)
    }
  }

  private sync(player: Player, send?: Send): void {
    const { room, profile } = player
    const role = room?.role(profile.id)
    const snapshot: OnlineSync = {
      profile,
      queued: this.#queue.has(profile.id),
      room: room && role ? room.snapshot(role, this.clock(), profile.id) : null,
    }
    if (send) send(snapshot)
    else for (const link of player.links) link(snapshot)
  }

  private publish(room: OnlineRoom): void {
    for (const id of [...room.ids, ...room.spectators]) {
      const client = this.#clients.get(id)
      if (client?.room === room) this.sync(client)
    }
    this.settle(room)
  }

  private settle(room: OnlineRoom): void {
    const match = room.completed()
    if (!match || this.#settled.has(room.id) || (this.#saving.get(room.id) ?? 0) > this.clock()) return
    this.#saving.set(room.id, Infinity)
    const rated = match.mode === 'ranked' && match.result.reason !== 'abandoned'
    if (rated) for (const id of room.ids) this.#pendingRatings.add(id)
    this.#settlements = this.#settlements.then(async () => {
      try {
        const profiles = await this.repository.finish(match)
        this.#settled.add(room.id)
        this.#saving.delete(room.id)
        if (rated) for (const id of room.ids) this.#pendingRatings.delete(id)
        const changedRooms = new Set([room])
        for (const profile of profiles) {
          const client = this.#clients.get(profile.id)
          if (client) {
            client.profile = profile
            if (!client.room) this.sync(client)
            else if (client.room !== room) {
              if (client.room.refresh(profile)) changedRooms.add(client.room)
              else this.sync(client)
            }
          }
          room.refresh(profile)
        }
        for (const changed of changedRooms) this.publish(changed)
      } catch (error) {
        console.error('Could not save match result:', error)
        this.#saving.set(room.id, this.clock() + 5000)
      }
    })
  }

  private newRoom(state: Player, config: OnlineConfig, password: string, watchers: boolean, mode: 'private' | 'ranked', bestOf: BestOf = 1): OnlineRoom | null {
    if (this.#rooms.size >= 500) return null
    let code: string
    do { code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]!).join('') }
    while (this.#rooms.has(code))
    const room = new OnlineRoom(code, mode, state.profile, config, password, watchers, this.clock(), bestOf)
    this.#rooms.set(code, room)
    state.room = room
    return room
  }

  private clearQueue(state: Player): void {
    const id = state.profile.id
    if (this.#queue.delete(id)) void this.index.remove(id).catch((error: unknown) => console.error('Queue cleanup:', error))
  }

  private drop(room: OnlineRoom): void {
    this.#rooms.delete(room.code)
    this.#listed.delete(room.code)
    this.#settled.delete(room.id)
    this.#saving.delete(room.id)
    for (const id of [...room.ids, ...room.spectators]) {
      const client = this.#clients.get(id)
      if (client?.room !== room) continue
      client.room = null
      this.sync(client)
      this.release(client)
    }
  }

  private leave(state: Player): void {
    const { room, profile } = state
    this.clearQueue(state)
    if (room) {
      state.room = null
      if (room.status === 'waiting' && room.role(profile.id) === 'first') this.drop(room)
      else { room.exit(profile.id, this.clock()); this.publish(room) }
    }
    this.sync(state)
  }

  private async perform(state: Player, command: OnlineCommand): Promise<OnlineAck> {
    const { room, profile } = state
    switch (command.type) {
      case 'create': {
        if (room) return rejected('already-in-room')
        if (command.publicName && command.password) return rejected('invalid-input')
        this.clearQueue(state)
        const created = this.newRoom(state, command.config, command.password, command.spectators, 'private', command.bestOf)
        if (!created) return rejected('capacity')
        if (command.publicName) this.#listed.set(created.code, {
          name: command.publicName, hostId: profile.id, config: command.config, bestOf: command.bestOf ?? 1,
        })
        this.publish(created)
        return ok
      }
      case 'join': {
        const target = this.#rooms.get(command.code)
        if (!target) return rejected('room-missing')
        if (room === target) return ok
        if (room) return rejected('already-in-room')
        if (!target.accepts(command.password)) return rejected('bad-password')
        const joined = target.join(profile, command.role, this.clock())
        if (joined.ok) { this.clearQueue(state); state.room = target; this.publish(target) }
        return joined
      }
      case 'rematch': {
        if (!room || room.id !== command.roomId) return rejected('not-in-room')
        if (command.action === 'accept') {
          await this.#settlements
          if (state.room !== room) return rejected('not-in-room')
          if (!this.#settled.has(room.id)) return rejected('rating-pending')
        }
        const result = room.rematch(profile.id, command.action, command.offer, this.clock())
        if (result instanceof OnlineRoom) {
          this.#settled.delete(room.id)
          this.#rooms.set(room.code, result)
          for (const id of [...room.ids, ...room.spectators]) {
            const participant = this.#clients.get(id)
            if (participant?.room === room) participant.room = result
          }
          this.publish(result)
          return ok
        }
        if (result.ok) this.publish(room)
        return result
      }
      case 'leave':
        if (!room || room.id !== command.roomId) return rejected('not-in-room')
        if (room.role(profile.id) !== 'spectator' && (room.status === 'playing' || room.status === 'paused')) {
          this.sync(state)
          return rejected('resign-required')
        }
        this.leave(state)
        return ok
      case 'queue': {
        if (!command.enabled) { this.clearQueue(state); this.sync(state); return ok }
        if (room) return rejected('already-in-room')
        if (this.#queue.has(profile.id)) return ok
        if (this.#queue.size >= 1000) return rejected('capacity')
        try {
          // The previous match may just have ended. Use its final rating for the new search.
          await this.#settlements
          if (this.#pendingRatings.has(profile.id)) return rejected('rating-pending')
          const updated = await this.repository.get(profile.id)
          if (!updated || state.links.size === 0) return rejected('disconnected')
          const entry = { player: state, at: this.clock(), rating: updated.eloRating }
          await this.index.add(profile.id, entry.rating)
          if (state.links.size === 0) {
            await this.index.remove(profile.id)
            return rejected('disconnected')
          }
          state.profile = updated
          this.#queue.set(profile.id, entry)
          this.sync(state)
          return ok
        } catch (error) {
          console.error('Could not queue player:', error)
          return rejected('queue-unavailable')
        }
      }
      case 'move': {
        if (!room || room.id !== command.roomId) return rejected('not-in-room')
        const revision = room.revision
        const result = room.move(profile.id, command.seqId, command.intent, this.clock(), command.position)
        if (room.revision !== revision) this.publish(room)
        else if (result.ok || result.error === 'sequence-gap' || result.error === 'stale-position') this.sync(state)
        return result
      }
      case 'guess': {
        if (!room || room.id !== command.roomId) return rejected('not-in-room')
        const revision = room.revision
        const result = room.guess(profile.id, command.position, command.cell, this.clock())
        if (room.revision !== revision) this.publish(room)
        else if (result.ok) this.sync(state)
        return result
      }
      case 'chat': {
        if (!room || room.id !== command.roomId) return rejected('not-in-room')
        const result = room.chat(profile, command.message, this.clock())
        if (result.ok) this.publish(room)
        return result
      }
    }
  }

  sweep(at: number): void {
    for (const room of this.#rooms.values()) {
      if (room.status === 'waiting' && at - room.createdAt >= 20 * 60_000) {
        this.drop(room)
        continue
      }
      const revision = room.revision
      room.advance(at)
      if (room.revision !== revision) this.publish(room)
      if (room.endedAt !== null) {
        this.settle(room)
        if (this.#settled.has(room.id) && at - room.endedAt >= 5 * 60_000) this.drop(room)
      }
    }
  }

  async match(): Promise<void> {
    if (this.#matching || this.#queue.size < 2 || this.#rooms.size >= 500) return
    this.#matching = true
    try {
      const ids = new Set(await this.index.snapshot())
      // Rebuild lost index entries (e.g. Redis eviction) from this lobby's live queue.
      const missing = [...this.#queue].filter(([id]) => !ids.has(id))
      await Promise.all(missing.map(async ([id, entry]) => {
        await this.index.add(id, entry.rating)
        if (this.#queue.get(id) === entry) ids.add(id)
      }))
      const byRating = [...ids].flatMap((id) => {
        const entry = this.#queue.get(id)
        return entry ? [entry] : []
      }).sort((a, b) => a.rating - b.rating)
      const entries = [...byRating].sort((a, b) => a.at - b.at)
      const isWaiting = (entry: QueueEntry): boolean => this.#queue.get(entry.player.profile.id) === entry
        && !entry.player.busy && !entry.player.room && entry.player.links.size > 0
      const at = this.clock()
      for (const entry of entries) {
        if (!isWaiting(entry)) continue
        const spread = range(entry, at)
        let opponent: QueueEntry | undefined
        let distance = Infinity
        for (let index = lowerBound(byRating, entry.rating - spread); index < byRating.length; index += 1) {
          const other = byRating[index]!
          if (other.rating > entry.rating + spread) break
          const difference = Math.abs(other.rating - entry.rating)
          if (other === entry || !isWaiting(other) || difference > range(other, at)) continue
          if (!opponent || other.at < opponent.at || (other.at === opponent.at && difference < distance)) {
            opponent = other
            distance = difference
          }
        }
        if (!opponent) continue
        const room = this.newRoom(entry.player, rankedConfig, '', true, 'ranked')
        if (!room) return
        room.join(opponent.player.profile, 'player', this.clock())
        opponent.player.room = room
        this.clearQueue(entry.player)
        this.clearQueue(opponent.player)
        this.publish(room)
      }
    } catch (error) {
      console.error('Matchmaking failed:', error)
    } finally {
      this.#matching = false
    }
  }

  async close(): Promise<void> {
    await this.#settlements
    // The sweep timer has stopped. Give failed writes one last attempt before closing SQL.
    for (const room of this.#rooms.values()) {
      if (this.#saving.delete(room.id)) this.settle(room)
    }
    await this.#settlements
  }
}
