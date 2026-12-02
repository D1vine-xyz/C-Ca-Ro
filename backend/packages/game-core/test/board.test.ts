import { describe, expect, it } from 'vitest'
import type { Rules, Stone } from '@caro/shared-types'
import { Board, defaultConfig, zobristStone } from '../src/index.js'
import type { Point, WinningLine } from '../src/index.js'

const caro: Rules = { kind: 'caro-vietnamese', overline: false, edgeBlocks: false }
const freestyle: Rules = { kind: 'freestyle' }
const standard: Rules = { kind: 'standard' }

function at(row: number, col: number): Point {
  return { row, col }
}

function place(board: Board, point: Point, stone: Stone = 1, rules: Rules = caro) {
  const result = board.place(point, stone, rules)
  if (!result.ok) throw new Error(result.error)
  return result
}

function horizontal(positions: number[], gaps: number[], rules: Rules): WinningLine | null {
  let board = Board.create(defaultConfig.board)
  for (const col of gaps) board = place(board, at(3, col), 2, rules).board
  let line: WinningLine | null = null
  for (const col of positions) {
    const result = place(board, at(3, col), 1, rules)
    board = result.board
    line = result.winningLine
  }
  return line
}

describe('board bounds and storage', () => {
  it.each([15, 19, 20] as const)('creates an independent flat %i board', (size) => {
    const base = Board.create({ kind: 'fixed', size })
    expect(base.toCells()).toBeInstanceOf(Uint8Array)
    expect(base.toCells().length).toBe(size * size)
    const { board } = place(base, at(size - 1, size - 1), 2)
    board.toCells().fill(1)
    expect(board.stoneAt(size - 1, size - 1)).toBe(2)
    expect(base.stoneAt(size - 1, size - 1)).toBe(0)
    expect(board.full).toBe(false)
    expect(board.occupied).toBe(1)
    expect(board.emptyAt(size * size - 2)).toEqual(at(size - 1, size - 2))
    expect(board.emptyAt(size * size - 1)).toBeNull()
    expect(board.emptyAt(-1)).toBeNull()
    expect(board.emptyAt(0.5)).toBeNull()
    expect(board.place(at(size - 1, size - 1), 2, caro)).toEqual({ ok: false, error: 'occupied' })
    for (const point of [at(-1, 0), at(size, 0), at(0, size), at(1.5, 0), at(0, NaN)]) {
      expect(board.stoneAt(point.row, point.col)).toBe(0)
      expect(board.place(point, 1, caro)).toEqual({ ok: false, error: 'out-of-bounds' })
    }
  })

  it('expands every edge, preserves coordinates and hashes, and enforces the optional allocation limit', () => {
    const initial = Board.create({ kind: 'expanding', size: 15 })
    const middle = place(initial, at(7, 7), 2).board
    expect(middle.bounds).toEqual(initial.bounds)
    const upperLeft = place(middle, at(2, 2)).board
    expect(upperLeft.bounds).toEqual({ minRow: -8, minCol: -8, height: 23, width: 23 })
    const lowerRight = place(upperLeft, at(12, 12), 2).board
    expect(lowerRight.bounds).toEqual({ minRow: -8, minCol: -8, height: 31, width: 31 })
    expect(lowerRight.stoneAt(7, 7)).toBe(2)
    expect(lowerRight.emptyAt(0)).toEqual(at(-8, -8))
    const negative = place(lowerRight, at(-7, -7)).board
    expect(negative.hash).toBe(lowerRight.hash ^ zobristStone(-7, -7, 1))
    expect(negative.stoneAt(-7, -7)).toBe(1)
    expect(negative.stoneAt(2, 2)).toBe(1)

    const limited = Board.create({ kind: 'expanding', size: 15, maxCells: 400 })
    expect(limited.place(at(0, 0), 1, caro)).toEqual({ ok: false, error: 'board-capacity' })
    expect(limited.occupied).toBe(0)
  })
})

describe('winning lines', () => {
  it.each([
    [0, 0, 0, 1], [0, 14, 1, 0], [14, 0, -1, 1], [14, 14, -1, -1],
    [8, 0, 0, 1], [14, 8, -1, 0],
  ])('wins from %i,%i towards %i,%i including both diagonal axes', (row, col, dr, dc) => {
    let board = Board.create(defaultConfig.board)
    const points = Array.from({ length: 5 }, (_, index) => at(row! + index * dr!, col! + index * dc!))
    for (const i of [0, 1, 3, 4]) {
      const next = place(board, points[i]!)
      expect(next.winningLine).toBeNull()
      board = next.board
    }
    const line = place(board, points[2]!).winningLine
    expect(line?.length).toBe(5)
    expect(line?.cells).toHaveLength(5)
    expect(line?.cells).toEqual(expect.arrayContaining(points))
  })

  it('applies blocked ends, optional walls, and overline independently', () => {
    const five = [1, 2, 4, 5, 3]
    expect(horizontal(five, [0, 6], caro)).toBeNull()
    expect(horizontal(five, [0, 6], freestyle)?.length).toBe(5)
    expect(horizontal(five, [0, 6], standard)?.length).toBe(5)
    expect(horizontal(five, [0, 6], { kind: 'swap2' })?.length).toBe(5)
    expect(horizontal([0, 1, 3, 4, 2], [5], caro)?.length).toBe(5)
    expect(horizontal([0, 1, 3, 4, 2], [5], { ...caro, edgeBlocks: true })).toBeNull()
    const six = [1, 2, 4, 5, 6, 3]
    expect(horizontal(six, [], standard)).toBeNull()
    expect(horizontal(six, [], caro)).toBeNull()
    expect(horizontal(six, [], freestyle)?.length).toBe(6)
    expect(horizontal(six, [], { ...caro, overline: true })?.length).toBe(6)
  })

  it('checks far ends of an overline and reports a five-stone highlight with precise run endpoints', () => {
    const long = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 6]
    const rules: Rules = { kind: 'caro-vietnamese', edgeBlocks: false, overline: true }
    expect(horizontal(long, [0, 13], rules)).toBeNull()
    expect(horizontal(long, [13], rules)).toEqual({
      length: 12, start: at(3, 1), end: at(3, 12),
      cells: [at(3, 2), at(3, 3), at(3, 4), at(3, 5), at(3, 6)],
    })
  })

  it('keeps runs through expansion and deterministically picks one axis for a double win', () => {
    let board = Board.create({ kind: 'expanding', size: 15 })
    for (const point of [at(3, 0), at(3, 1), at(3, 3), at(3, 4), at(1, 2), at(2, 2), at(4, 2), at(5, 2)]) {
      board = place(board, point).board
    }
    expect(place(board, at(3, 2)).winningLine?.cells).toEqual([0, 1, 2, 3, 4].map((col) => at(3, col)))
  })

  it('hashes colors and coordinates independently of placement order', () => {
    const start = Board.create(defaultConfig.board)
    const first = place(place(start, at(1, 1)).board, at(2, 0), 2).board
    const second = place(place(start, at(2, 0), 2).board, at(1, 1)).board
    expect(first.hash).toBe(second.hash)
    expect(first.hash).toBe(zobristStone(1, 1, 1) ^ zobristStone(2, 0, 2))
    expect(zobristStone(1, 1, 1)).not.toBe(zobristStone(1, 1, 2))
    expect(zobristStone(1, 2, 1)).not.toBe(zobristStone(2, 1, 1))
  })
})
