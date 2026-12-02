import { describe, expect, it } from 'vitest'
import { eloDelta, gameCommandSchema, gameConfigSchema, gameRecordSchema, sequencedCommandSchema } from '../src/index.js'

const config = {
  board: { kind: 'expanding', size: 19, maxCells: 900 },
  rules: { kind: 'caro-vietnamese', overline: true, edgeBlocks: false },
  clock: { kind: 'fischer', initialMs: 300_000, incrementMs: 5000 },
  randomSeed: 11,
}
const place = { type: 'place', actor: 'first', row: -8, col: 10, at: 90 }

describe('strict network schemas', () => {
  it('validates signed integer coordinates, sequence IDs and known actions', () => {
    expect(sequencedCommandSchema.parse({ seqId: 1, command: place })).toEqual({ seqId: 1, command: place })
    expect(sequencedCommandSchema.safeParse({ seqId: 0, command: place }).success).toBe(false)
    expect(sequencedCommandSchema.safeParse({ seqId: 1, command: place, extra: true }).success).toBe(false)
    for (const command of [
      { ...place, at: -1 }, { ...place, row: 0.5 }, { ...place, col: Number.MAX_SAFE_INTEGER + 1 },
      { ...place, actor: 'spectator' }, { ...place, extra: true }, { type: 'teleport', at: 1 },
      { type: 'choose-color', actor: 'second', at: 1, stone: 0 }, { type: 'tick', actor: 'second', at: 1 },
    ]) expect(gameCommandSchema.safeParse(command).success).toBe(false)
  })

  it('validates record version and configuration limits', () => {
    expect(gameRecordSchema.safeParse({ version: 1, config, startedAt: 0, commands: [place] }).success).toBe(true)
    expect(gameRecordSchema.safeParse({ version: 3, config, startedAt: 0, commands: [] }).success).toBe(false)
    for (const invalid of [
      { ...config, board: { kind: 'fixed', size: 16 } },
      { ...config, board: { kind: 'expanding', size: 20, maxCells: 399 } },
      { ...config, clock: { ...config.clock, initialMs: 0 } },
      { ...config, rules: { kind: 'standard', edgeBlocks: false } },
      { ...config, randomSeed: -1 },
    ]) expect(gameConfigSchema.safeParse(invalid).success).toBe(false)
  })

  it('computes symmetric Elo changes at equal or unequal ratings', () => {
    expect(eloDelta(1200, 1200, 1)).toBe(16)
    expect(eloDelta(1200, 1200, 0)).toBe(-16)
    expect(eloDelta(1200, 1200, 0.5)).toBe(0)
    expect(eloDelta(900, 1300, 1)).toBe(-eloDelta(1300, 900, 0))
    expect(eloDelta(1200, 1200, 1, 20)).toBe(10)
  })
})
