import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { Timeline, clockAt } from '@caro/game-core'
import type { Point } from '@caro/game-core'
import type { GameConfig, GameRecord, Seat } from '@caro/shared-types'
import type { BestOf, ChatInput, ChatMessage, Guest, MoveIntent, OnlineAck, OnlineConfig, RoomResult, RoomRole, RoomSnapshot } from '@caro/shared-types/online'
import type { FinishedMatch } from './repository.js'

type Member = { profile: Guest; offlineAt: number | null; seq: number }
const grace = 60_000
const ok = { ok: true } as const
export const rejected = (error: string): OnlineAck => ({ ok: false, error })
const seats = ['first', 'second'] as const
const opposite = (seat: Seat): Seat => seat === 'first' ? 'second' : 'first'
const member = (profile: Guest): Member => ({ profile, offlineAt: null, seq: 0 })
const chatFilter = /(?<![\p{L}\p{N}])(?:địt|đụ|lồn|cặc|buồi|fuck|shit|bitch)(?![\p{L}\p{N}])/giu
const sanitizeChat = (text: string): string => {
  const filtered = text.normalize('NFKC').replace(chatFilter, '***')
  return filtered.slice(0, 200).replace(/[\uD800-\uDBFF]$/, '').trim()
}

export const now = (): number => Math.floor(performance.timeOrigin + performance.now())

export class OnlineRoom {
  readonly id = randomUUID()
  readonly createdAt: number
  readonly spectators = new Set<string>()
  readonly first: Member
  readonly config: GameConfig & OnlineConfig
  readonly #salt: Buffer
  #rematch: RoomSnapshot['rematch']
  #series: RoomSnapshot['series']
  readonly #password: Buffer | null
  readonly #chat: (Omit<ChatMessage, 'sender'> & { seat: Seat })[] = []
  readonly #lastChat = new Map<string, number>()
  readonly #guesses = new Map<string, Point>()
  #guessResult: RoomSnapshot['guessResult'] = null
  #second: Member | null = null
  #timeline: Timeline
  #record: GameRecord | undefined
  #pausedAt: number | null = null
  #pausedTotal = 0
  #revision = 0
  #result: RoomResult | null = null
  #endedAt: number | null = null

  constructor(
    readonly code: string,
    readonly mode: 'private' | 'ranked',
    first: Guest,
    config: OnlineConfig,
    password: string | { salt: Buffer; hash: Buffer | null },
    readonly allowSpectators: boolean,
    at: number,
    bestOf: BestOf = 1,
  ) {
    this.createdAt = at
    if (mode === 'private' && bestOf !== 1) {
      this.#series = { bestOf, round: 1, first: 0, second: 0, winner: null, endedBy: null }
    }
    this.first = member(first)
    this.config = { ...config, randomSeed: randomInt(0x1_0000_0000) }
    this.#timeline = new Timeline(this.config, at)
    this.#salt = typeof password === 'string' ? randomBytes(16) : password.salt
    this.#password = typeof password !== 'string' ? password.hash : password ? this.digest(password) : null
  }

  private digest(password: string): Buffer {
    return createHash('sha256').update(this.#salt).update(password, 'utf8').digest()
  }

  accepts(password: string): boolean {
    return this.#password === null || timingSafeEqual(this.#password, this.digest(password))
  }

  get revision(): number { return this.#revision }
  get endedAt(): number | null { return this.#endedAt }
  get status(): RoomSnapshot['status'] {
    if (this.#result) return 'finished'
    if (!this.#second) return 'waiting'
    return this.#pausedAt === null ? 'playing' : 'paused'
  }

  role(id: string): RoomRole | null {
    if (this.first.profile.id === id) return 'first'
    if (this.#second?.profile.id === id) return 'second'
    return this.spectators.has(id) ? 'spectator' : null
  }

  private participant(seat: Seat): Member | null {
    return seat === 'first' ? this.first : this.#second
  }

  get ids(): readonly string[] {
    return this.#second ? [this.first.profile.id, this.#second.profile.id] : [this.first.profile.id]
  }

  join(guest: Guest, role: 'player' | 'spectator', at: number): OnlineAck {
    // Lobby handles duplicate joins. A former player must not re-enter as a spectator with chat privileges.
    if (this.role(guest.id)) return rejected('room-full')
    if (role === 'spectator') {
      if (!this.allowSpectators) return rejected('spectators-disabled')
      if (this.spectators.size >= 64) return rejected('spectators-full')
      this.spectators.add(guest.id)
    } else {
      if (this.status !== 'waiting') return rejected('room-full')
      if (this.first.offlineAt !== null) return rejected('host-offline')
      this.#second = member(guest)
      this.#timeline = new Timeline(this.config, at)
      this.#record = undefined
    }
    this.#revision += 1
    return ok
  }

  transport(id: string, connected: boolean, at: number): boolean {
    const role = this.role(id)
    if (role === null || role === 'spectator') return false
    const player = this.participant(role)!
    this.advance(at)
    if (connected === (player.offlineAt === null)) return false
    player.offlineAt = connected ? null : at
    if (!connected) this.#rematch = undefined
    const second = this.#second
    if (!this.#result && second) {
      if (!connected && this.#pausedAt === null) this.#pausedAt = at
      if (connected && this.#pausedAt !== null && this.first.offlineAt === null && second.offlineAt === null) {
        this.#pausedTotal += at - this.#pausedAt
        this.#pausedAt = null
      }
    }
    this.#revision += 1
    return true
  }

  rematch(id: string, action: 'offer' | 'cancel' | 'accept', offer: string | null, at: number): OnlineAck | OnlineRoom {
    const role = this.role(id)
    if (!role || role === 'spectator') return rejected('spectator')
    if (!this.#result || this.mode !== 'private' || !this.#second || this.first.offlineAt !== null
        || this.#second.offlineAt !== null) return rejected('rematch-unavailable')
    if (action === 'offer') {
      if (offer || this.#rematch) return rejected('rematch-unavailable')
      this.#rematch = { id: randomUUID(), seat: role }
    } else {
      if (!this.#rematch || offer !== this.#rematch.id) return rejected('rematch-unavailable')
      if (action === 'accept') {
        if (role === this.#rematch.seat) return rejected('rematch-unavailable')
        const series = this.#series
        const next = new OnlineRoom(this.code, 'private', this.#second.profile, this.config,
          { salt: this.#salt, hash: this.#password }, this.allowSpectators, at, series?.bestOf)
        if (series && !series.endedBy) {
          // Scores follow the players when their seats rotate, including after a draw.
          next.#series = { ...series, round: series.round + 1, first: series.second, second: series.first }
        }
        next.join(this.first.profile, 'player', at)
        for (const spectator of this.spectators) next.spectators.add(spectator)
        return next
      }
      this.#rematch = undefined
    }
    this.#revision += 1
    return ok
  }

  private logicalTime(at: number): number {
    return Math.max(this.#timeline.state.lastEventAt, (this.#pausedAt ?? at) - this.#pausedTotal)
  }

  private finish(result: RoomResult, at: number): void {
    this.#guesses.clear()
    const series = this.#series
    if (series) {
      const winner = result.winner
      if (winner) series[winner]++
      if (result.reason === 'abandoned') series.endedBy = 'abandoned'
      else if (winner && (result.reason === 'disconnect' || series[winner] > series.bestOf / 2)) {
        series.winner = winner
        series.endedBy = result.reason === 'disconnect' ? 'forfeit' : 'score'
      }
    }
    this.#result = result
    this.#endedAt = at
    this.#revision += 1
  }

  private collectGameOutcome(at: number): void {
    const game = this.#timeline.state.outcome
    if (game) this.finish({ winner: game.kind === 'win' ? game.winner : null, reason: game.reason }, at)
  }

  guess(id: string, position: number, cell: Point, at: number): OnlineAck {
    if (!this.spectators.has(id)) return rejected('guess-spectator')
    this.advance(at)
    if (this.status !== 'playing') return rejected(this.status)
    if (position !== this.#timeline.index) return rejected('stale-position')
    if (this.#guesses.has(id)) return rejected('guess-locked')
    const game = this.#timeline.state
    if (!game.turn?.stone) return rejected('guess-no-placement')
    if (!game.board.contains(cell.row, cell.col)) return rejected('out-of-bounds')
    if (game.board.stoneAt(cell.row, cell.col) !== 0) return rejected('occupied')
    this.#guesses.set(id, cell)
    return ok
  }

  private revealGuess(previousMoves: number): void {
    const moves = this.#timeline.state.moves
    if (moves.length === previousMoves) return
    const { row, col } = moves.at(-1)!
    const votes = new Map<string, Point & { count: number }>()
    for (const cell of this.#guesses.values()) {
      const key = cell.row + ',' + cell.col
      votes.set(key, { ...cell, count: (votes.get(key)?.count ?? 0) + 1 })
    }
    this.#guessResult = votes.size ? {
      move: { row, col }, total: this.#guesses.size,
      correct: votes.get(row + ',' + col)?.count ?? 0, votes: [...votes.values()],
    } : null
    this.#guesses.clear()
  }

  private forfeitSeries(winner: Seat | null): void {
    if (!this.#series || this.#series.endedBy) return
    this.#series.winner = winner
    this.#series.endedBy = winner ? 'forfeit' : 'abandoned'
    this.#rematch = undefined
    this.#revision += 1
  }

  advance(at: number): void {
    const second = this.#second
    if (!second) return
    if (this.#result && (!this.#series || this.#series.endedBy)) return
    if (this.#result || this.#pausedAt !== null) {
      const missed = seats.filter((seat) => {
        const gap = this.participant(seat)!.offlineAt
        return gap !== null && gap + grace <= at
      })
      if (missed.length > 0) {
        const bothAbsent = this.first.offlineAt !== null && second.offlineAt !== null
        const winner = bothAbsent ? null : opposite(missed[0]!)
        if (this.#result) this.forfeitSeries(winner)
        else this.finish({ winner, reason: bothAbsent ? 'abandoned' : 'disconnect' }, at)
      }
      return
    }
    const game = this.#timeline.state
    const logicalAt = this.logicalTime(at)
    if (game.turn && clockAt(game, game.turn.seat, logicalAt) === 0) {
      const tick = this.#timeline.dispatch({ type: 'tick', at: logicalAt })
      if (tick.ok) {
        this.revealGuess(game.moves.length)
        this.#record = undefined
        this.#revision += 1
        this.collectGameOutcome(at)
      }
    }
  }

  move(id: string, seq: number, intent: MoveIntent, at: number, position?: number): OnlineAck {
    const role = this.role(id)
    if (role !== 'first' && role !== 'second') return rejected('spectator')
    const player = this.participant(role)!
    if (seq <= player.seq) return ok
    if (seq !== player.seq + 1) return rejected('sequence-gap')
    const expected = position ?? this.#timeline.index
    this.advance(at)
    if (intent.type === 'resign') {
      if (this.status !== 'playing' && this.status !== 'paused') return rejected(this.status)
      player.seq = seq
      this.finish({ winner: opposite(role), reason: 'resign' }, at)
      return ok
    }
    if (this.status !== 'playing') return rejected(this.status)
    if (expected !== this.#timeline.index) return rejected('stale-position')
    const previousMoves = this.#timeline.state.moves.length
    const verdict = this.#timeline.dispatch({ ...intent, actor: role, at: this.logicalTime(at) })
    if (!verdict.ok) return rejected(verdict.error)
    this.revealGuess(previousMoves)
    this.#record = undefined
    player.seq = seq
    this.#revision += 1
    this.collectGameOutcome(at)
    return ok
  }

  exit(id: string, at: number): void {
    const role = this.role(id)
    if (role === 'spectator') {
      this.spectators.delete(id)
      this.#guesses.delete(id)
      this.#revision += 1
    } else if (role && (this.status === 'playing' || this.status === 'paused')) {
      this.advance(at)
      if (!this.#result) this.finish({ winner: opposite(role), reason: 'resign' }, at)
    } else if (role && this.status === 'finished') {
      this.transport(id, false, at)
      this.forfeitSeries(opposite(role))
    }
  }

  chat(guest: Guest, input: ChatInput, at: number): OnlineAck {
    const role = this.role(guest.id)
    if (!role) return rejected('not-in-room')
    if (role === 'spectator') return rejected('spectator')
    if (!this.#second) return rejected('waiting')
    const previous = this.#lastChat.get(guest.id)
    if (previous !== undefined && at - previous < 1000) return rejected('chat-rate')
    const message = input.kind === 'text'
      ? { kind: 'text' as const, text: sanitizeChat(input.text) } : input
    if (message.kind === 'text' && !message.text) return rejected('invalid-input')
    this.#lastChat.set(guest.id, at)
    this.#chat.push({ id: randomUUID(), seat: role, at, message })
    if (this.#chat.length > 40) this.#chat.shift()
    this.#revision += 1
    return ok
  }

  refresh(guest: Guest): boolean {
    const role = this.role(guest.id)
    if (role !== 'first' && role !== 'second') return false
    this.participant(role)!.profile = guest
    this.#revision += 1
    return true
  }

  snapshot(role: RoomRole, at: number, viewerId?: string): RoomSnapshot {
    const first = this.first
    const second = this.#second
    const record = this.#record ??= this.#timeline.record()
    const game = this.#timeline.state
    const upcoming = seats.flatMap((seat) => {
      const gap = this.participant(seat)?.offlineAt
      return gap === null || gap === undefined ? [] : [gap + grace]
    })
    const logicalAt = this.status === 'waiting' ? game.turnStartedAt : this.logicalTime(this.#endedAt ?? at)
    return {
      roomId: this.id, code: this.code, mode: this.mode, revision: this.#revision, status: this.status, role,
      players: {
        first: { profile: first.profile, connected: first.offlineAt === null },
        second: second ? { profile: second.profile, connected: second.offlineAt === null } : null,
      },
      spectators: this.spectators.size, record,
      ...(this.#series ? { series: { ...this.#series } } : {}),
      ...(this.#rematch ? { rematch: this.#rematch } : {}),
      seq: role === 'spectator' ? 0 : this.participant(role)?.seq ?? 0,
      ...(this.#result ? { finishedAt: logicalAt } : {}),
      serverAt: at, reconnectUntil: this.status === 'paused' && upcoming.length ? Math.min(...upcoming) : null,
      remaining: { first: clockAt(game, 'first', logicalAt), second: clockAt(game, 'second', logicalAt) },
      guess: role === 'spectator' && viewerId ? this.#guesses.get(viewerId) ?? null : null,
      guessResult: this.#guessResult ?? null,
      result: this.#result, chat: role === 'spectator' ? [] : this.#chat.map(({ seat, ...entry }) => ({
        ...entry, sender: this.participant(seat)!.profile.username,
      })),
    }
  }

  completed(): FinishedMatch | null {
    if (!this.#second || !this.#result || this.#endedAt === null) return null
    return {
      id: this.id, code: this.code, mode: this.mode, first: this.first.profile.id, second: this.#second.profile.id,
      record: this.#record ??= this.#timeline.record(), result: this.#result, endedAt: this.#endedAt,
    }
  }
}
