import { gameRecordSchema } from '@caro/shared-types'
import type { GameCommand, GameConfig, GameRecord } from '@caro/shared-types'
import { applyCommand, createGame, defaultConfig } from './game.js'
import type { GameResult, GameState } from './game.js'

export class RecordError extends Error {
  override readonly name = 'RecordError'
}

export function replay(record: GameRecord): GameState {
  return Timeline.fromRecord(record).state
}

export type HistoryResult =
  | { readonly ok: true; readonly state: GameState }
  | { readonly ok: false; readonly error: 'start-of-history' | 'end-of-history' }

export class Timeline {
  readonly #initial: GameState
  #state: GameState
  #commands: readonly GameCommand[] = Object.freeze([])
  #index = 0

  constructor(config: GameConfig = defaultConfig, startedAt = 0) {
    this.#initial = this.#state = createGame(config, startedAt)
  }

  static fromRecord(input: unknown): Timeline {
    const parsed = gameRecordSchema.safeParse(input)
    if (!parsed.success) throw new RecordError('Invalid record schema')
    const { config, startedAt, commands } = parsed.data
    const timeline = new Timeline(config, startedAt)
    timeline.#commands = Object.freeze(commands.map((command) => Object.freeze(command)))
    timeline.seek(commands.length)
    return timeline
  }

  get state(): GameState {
    return this.#state
  }

  get index(): number {
    return this.#index
  }

  get length(): number {
    return this.#commands.length
  }

  dispatch(command: GameCommand): GameResult {
    const next = applyCommand(this.#state, command)
    if (next.ok) {
      this.#state = next.state
      this.#commands = Object.freeze([
        ...this.#commands.slice(0, this.#index), Object.freeze({ ...command }),
      ])
      this.#index += 1
    }
    return next
  }

  seek(index: number): GameState {
    if (!Number.isSafeInteger(index) || index < 0 || index > this.#commands.length) {
      throw new RangeError('Invalid history index')
    }

    let state = this.#state
    let start = this.#index
    if (index < start) {
      state = this.#initial
      start = 0
    }

    for (let cursor = start; cursor < index; cursor += 1) {
      const next = applyCommand(state, this.#commands[cursor]!)
      if (!next.ok) throw new RecordError(`Invalid command ${cursor + 1}: ${next.error}`)
      state = next.state
    }

    this.#state = state
    this.#index = index
    return state
  }

  undo(): HistoryResult {
    if (this.#index === 0) return { ok: false, error: 'start-of-history' }
    return { ok: true, state: this.seek(this.#index - 1) }
  }

  redo(): HistoryResult {
    if (this.#index === this.#commands.length) return { ok: false, error: 'end-of-history' }
    return { ok: true, state: this.seek(this.#index + 1) }
  }

  history(): GameRecord {
    return Object.freeze({
      version: 1,
      config: this.#initial.config,
      startedAt: this.#initial.lastEventAt,
      commands: this.#commands,
    })
  }

  record(): GameRecord {
    return Object.freeze({ ...this.history(), commands: Object.freeze(this.#commands.slice(0, this.#index)) })
  }
}
