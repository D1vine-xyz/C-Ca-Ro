import type { GameConfig, Rules, Stone } from '@caro/shared-types'
import { zobristStone } from './zobrist.js'

export interface Point {
  readonly row: number
  readonly col: number
}

export interface Bounds {
  readonly minRow: number
  readonly minCol: number
  readonly height: number
  readonly width: number
}

export interface WinningLine {
  readonly start: Point
  readonly end: Point
  readonly length: number
  readonly cells: readonly Point[]
}

export type BoardError = 'out-of-bounds' | 'occupied' | 'board-capacity'
export type Placement =
  | { readonly ok: true; readonly board: Board; readonly winningLine: WinningLine | null }
  | { readonly ok: false; readonly error: BoardError }

const axes = [[0, 1], [1, 0], [1, 1], [1, -1]] as const
const expansionStep = 8
const expansionMargin = 3
const defaultMaxCells = 16_777_216
type Cell = 0 | Stone
type Runs = readonly ReadonlyMap<string, number>[]

function pointKey(row: number, col: number): string {
  return row + ',' + col
}

export function containsPoint(bounds: Bounds, row: number, col: number): boolean {
  return row >= bounds.minRow && col >= bounds.minCol
    && row < bounds.minRow + bounds.height && col < bounds.minCol + bounds.width
}

function indexOf(bounds: Bounds, row: number, col: number): number {
  return (row - bounds.minRow) * bounds.width + col - bounds.minCol
}

function grow(bounds: Bounds, { row, col }: Point): Bounds {
  const top = row - bounds.minRow < expansionMargin ? expansionStep : 0
  const left = col - bounds.minCol < expansionMargin ? expansionStep : 0
  const bottom = bounds.minRow + bounds.height - 1 - row < expansionMargin ? expansionStep : 0
  const right = bounds.minCol + bounds.width - 1 - col < expansionMargin ? expansionStep : 0
  return {
    minRow: bounds.minRow - top,
    minCol: bounds.minCol - left,
    height: bounds.height + top + bottom,
    width: bounds.width + left + right,
  }
}

export function boundsAfterPlacement(bounds: Bounds, point: Point, config: GameConfig['board']): Bounds | null {
  if (config.kind === 'fixed') return bounds
  const expanded = grow(bounds, point)
  return expanded.width * expanded.height <= (config.maxCells ?? defaultMaxCells) ? expanded : null
}

export function isWinningRun(rules: Rules, length: number, blockedBefore: boolean, blockedAfter: boolean): boolean {
  switch (rules.kind) {
    case 'freestyle':
      return length >= 5
    case 'caro-vietnamese':
      return (rules.overline ? length >= 5 : length === 5) && !(blockedBefore && blockedAfter)
    case 'standard':
    case 'swap2':
      return length === 5
  }
}

export class Board {
  readonly #cells: Uint8Array
  readonly #runs: Runs
  readonly bounds: Bounds

  private constructor(
    bounds: Bounds,
    cells: Uint8Array,
    runs: Runs,
    readonly expanding: boolean,
    private readonly config: GameConfig['board'],
    readonly occupied: number,
    readonly hash: bigint,
  ) {
    this.bounds = Object.freeze(bounds)
    this.#cells = cells
    this.#runs = runs
    Object.freeze(this)
  }

  static create(config: GameConfig['board']): Board {
    const { size, kind } = config
    return new Board(
      { minRow: 0, minCol: 0, height: size, width: size },
      new Uint8Array(size * size), axes.map(() => new Map()), kind === 'expanding',
      Object.freeze({ ...config }), 0, 0n,
    )
  }

  get full(): boolean {
    return this.occupied === this.#cells.length
  }

  contains(row: number, col: number): boolean {
    return Number.isSafeInteger(row) && Number.isSafeInteger(col) && containsPoint(this.bounds, row, col)
  }

  stoneAt(row: number, col: number): Cell {
    return this.contains(row, col) ? this.#cells[indexOf(this.bounds, row, col)] as Cell : 0
  }

  toCells(): Uint8Array {
    return this.#cells.slice()
  }

  emptyAt(rank: number): Point | null {
    if (!Number.isSafeInteger(rank) || rank < 0 || rank >= this.#cells.length - this.occupied) return null
    const { minRow, minCol, width } = this.bounds
    let index = -1
    do {
      index = this.#cells.indexOf(0, index + 1)
      rank -= 1
    } while (rank >= 0)
    return { row: minRow + Math.floor(index / width), col: minCol + index % width }
  }

  place(point: Point, stone: Stone, rules: Rules): Placement {
    const { row, col } = point
    if (!this.contains(row, col)) return { ok: false, error: 'out-of-bounds' }
    if (this.stoneAt(row, col) !== 0) return { ok: false, error: 'occupied' }
    const old = this.bounds
    const bounds = boundsAfterPlacement(old, point, this.config)
    if (!bounds) return { ok: false, error: 'board-capacity' }

    let cells: Uint8Array
    if (bounds.width !== old.width || bounds.height !== old.height) {
      cells = new Uint8Array(bounds.height * bounds.width)
      for (let rowIndex = 0; rowIndex < old.height; rowIndex += 1) {
        const offset = rowIndex * old.width
        cells.set(
          this.#cells.subarray(offset, offset + old.width),
          indexOf(bounds, old.minRow + rowIndex, old.minCol),
        )
      }
    } else {
      cells = this.#cells.slice()
    }
    cells[indexOf(bounds, row, col)] = stone

    let winningLine: WinningLine | null = null
    const runs = axes.map(([dr, dc], axis) => {
      // Only endpoints need entries. The newly occupied cell could touch only endpoints.
      const endpoints = new Map(this.#runs[axis])
      const previousKey = pointKey(row - dr, col - dc)
      const nextKey = pointKey(row + dr, col + dc)
      const left = this.stoneAt(row - dr, col - dc) === stone ? endpoints.get(previousKey)! : 0
      const right = this.stoneAt(row + dr, col + dc) === stone ? endpoints.get(nextKey)! : 0
      const length = left + 1 + right
      const start = { row: row - left * dr, col: col - left * dc }
      const end = { row: row + right * dr, col: col + right * dc }

      if (left > 0) endpoints.delete(previousKey)
      if (right > 0) endpoints.delete(nextKey)
      endpoints.set(pointKey(start.row, start.col), length)
      endpoints.set(pointKey(end.row, end.col), length)

      if (winningLine === null && this.wins(rules, stone, length, bounds, start, end, dr, dc)) {
        const first = Math.max(0, left - 4)
        const cells = Array.from({ length: 5 }, (_, offset) => Object.freeze({
          row: start.row + (first + offset) * dr,
          col: start.col + (first + offset) * dc,
        }))
        winningLine = Object.freeze({
          start: Object.freeze(start), end: Object.freeze(end), length, cells: Object.freeze(cells),
        })
      }
      return endpoints
    })
    return {
      ok: true,
      board: new Board(
        bounds, cells, runs, this.expanding, this.config, this.occupied + 1, this.hash ^ zobristStone(row, col, stone),
      ),
      winningLine,
    }
  }

  private wins(rules: Rules, stone: Stone, length: number, bounds: Bounds, start: Point, end: Point, dr: number, dc: number): boolean {
    const edgeBlocks = rules.kind === 'caro-vietnamese' && rules.edgeBlocks
    const opponent = stone === 1 ? 2 : 1
    const blocked = (row: number, col: number) => containsPoint(bounds, row, col)
      ? this.stoneAt(row, col) === opponent
      : edgeBlocks
    return isWinningRun(rules, length, blocked(start.row - dr, start.col - dc), blocked(end.row + dr, end.col + dc))
  }
}
