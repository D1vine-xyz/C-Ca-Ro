import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type { GameCommand, GameRecord } from '@caro/shared-types'
import {
  defaultConfig, exportJSON, exportSGF, importJSON, importSGF, positionHash,
  RecordError, replay, signRecord, Timeline, verifySignedRecord,
} from '../src/index.js'

function example(): Timeline {
  const timeline = new Timeline(defaultConfig, 5)
  timeline.dispatch({ type: 'place', actor: 'first', row: 3, col: 4, at: 10 })
  timeline.dispatch({ type: 'place', actor: 'second', row: 3, col: 5, at: 20 })
  timeline.dispatch({ type: 'offer-draw', actor: 'first', at: 30 })
  timeline.dispatch({ type: 'accept-draw', actor: 'second', at: 40 })
  return timeline
}

describe('timeline', () => {
  it('seeks, reports history boundaries, and only truncates redo on a legal new command', () => {
    const timeline = example()
    const finished = timeline.state
    expect(timeline.index).toBe(4)
    expect(timeline.length).toBe(4)
    expect(timeline.redo()).toEqual({ ok: false, error: 'end-of-history' })
    expect(timeline.undo().ok).toBe(true)
    expect(timeline.state.drawOffer).toBe('first')
    expect(timeline.redo().ok).toBe(true)
    expect(timeline.state.outcome).toEqual(finished.outcome)
    expect(positionHash(timeline.state)).toBe(positionHash(finished))

    expect(timeline.seek(0).board.occupied).toBe(0)
    expect(timeline.undo()).toEqual({ ok: false, error: 'start-of-history' })
    expect(timeline.seek(2).board.occupied).toBe(2)
    expect(timeline.record().commands).toHaveLength(2)
    const restored = Timeline.fromRecord(timeline.history())
    restored.seek(timeline.index)
    expect(restored.record()).toEqual(timeline.record())
    expect(restored.redo().ok).toBe(true)
    expect(restored.state.drawOffer).toBe('first')
    expect(timeline.dispatch({ type: 'place', actor: 'second', row: 4, col: 4, at: 21 }).ok).toBe(false)
    expect(timeline.length).toBe(4)
    expect(timeline.dispatch({ type: 'place', actor: 'first', row: 4, col: 4, at: 21 }).ok).toBe(true)
    expect(timeline.length).toBe(3)
    expect(timeline.state.moves).toHaveLength(3)
    expect(finished.outcome).toMatchObject({ kind: 'draw' })
    for (const index of [-1, 4, 0.5]) expect(() => timeline.seek(index)).toThrow(RangeError)
  })

  it('retains immutable copies of accepted commands, and defaults to the Caro configuration', () => {
    const timeline = new Timeline()
    expect(timeline.state.config).toEqual(defaultConfig)
    const command = { type: 'place', actor: 'first', row: 5, col: 5, at: 1 } as const
    const mutable = { ...command, row: 5 }
    timeline.dispatch(mutable)
    mutable.row = 6
    expect(timeline.record().commands[0]).toEqual(command)
    expect(Object.isFrozen(timeline.state.moves[0])).toBe(true)
  })

  it('rejects malformed or illegal replay commands', () => {
    const valid = example().record()
    expect(replay(valid).outcome).toMatchObject({ kind: 'draw' })
    const illegal: GameRecord = { ...valid, commands: [{ type: 'accept-draw', actor: 'second', at: 5 }] }
    expect(() => replay(illegal)).toThrow('no-draw-offer')
    expect(() => Timeline.fromRecord(illegal)).toThrow('no-draw-offer')
    expect(() => Timeline.fromRecord({ version: 2 })).toThrow(RecordError)
  })
})

describe('record interchange', () => {
  it('round-trips JSON and rejects malformed text or unexpected fields', () => {
    const timeline = example()
    const text = exportJSON(timeline.record())
    expect(importJSON(text).record()).toEqual(timeline.record())
    expect(importJSON(text).state.moves).toEqual(timeline.state.moves)
    expect(() => importJSON('{')).toThrow('Invalid JSON')
    expect(() => importJSON(text.replace('"version":1', '"version":1,"extra":true'))).toThrow('Invalid record schema')
  })

  it('round-trips SGF with metadata and rejects changes to visible moves or size', () => {
    const record = example().record()
    const sgf = exportSGF(record)
    expect(sgf).toContain('FF[4]GM[4]')
    expect(sgf).toContain(';B[ed];W[fd]')
    expect(importSGF(sgf).record()).toEqual(record)
    expect(() => importSGF(sgf.replace(';B[ed]', ';B[ef]'))).toThrow('differ')
    expect(() => importSGF(sgf.replace('SZ[15]', 'SZ[20]'))).toThrow('differ')
  })

  it('round-trips an expanded rectangular board with negative coordinates', () => {
    const timeline = new Timeline({ ...defaultConfig, board: { kind: 'expanding', size: 15 } })
    timeline.dispatch({ type: 'place', actor: 'first', row: 0, col: 7, at: 1 })
    timeline.dispatch({ type: 'place', actor: 'second', row: -2, col: 7, at: 2 })
    const record = timeline.record()
    const sgf = exportSGF(record)
    expect(sgf).toContain('SZ[15:23]')
    expect(importSGF(sgf).record()).toEqual(record)
    for (const row of [-7, -15, -23, -31]) {
      timeline.dispatch({ type: 'place', actor: timeline.state.turn!.seat, row, col: 10, at: timeline.state.lastEventAt + 1 })
    }
    expect(() => exportSGF(timeline.record())).toThrow('at most 52')
    expect(importJSON(exportJSON(timeline.record())).state.board.stoneAt(-31, 10)).toBe(2)
  })

  it('imports a plain linear FF4 file with metadata, escapes, and standard scoring', () => {
    const plain = String.raw` (;FF[4]GM[4]SZ[19]LB[ee:A][ff:B]C[a\]b` + '\\\n' + `c];B[aa];W[bb];C[note]) `
    const timeline = importSGF(plain)
    expect(timeline.state.config.board.size).toBe(19)
    expect(timeline.state.config.rules.kind).toBe('standard')
    expect(timeline.state.board.stoneAt(0, 0)).toBe(1)
    expect(timeline.state.board.stoneAt(1, 1)).toBe(2)
    expect(importSGF('(;FF[4]GM[4]SZ[15]B[aa])').state.board.occupied).toBe(1)
  })

  it.each([
    ['FF[4]', 'Expected an SGF game tree'],
    ['()', 'single linear'],
    ['(;FF[4]GM[4]SZ[15](;B[aa]))', 'single linear'],
    ['(;FF[4]GM[4]SZ[15])junk', 'single linear'],
    ['(;FF[4]GM[4]SZ[15]', 'single linear'],
    ['(;FF[4]GM[4]SZ[15]C)', 'Missing SGF property value'],
    ['(;FF[4]GM[4]SZ[15]SZ[15])', 'Duplicate SGF property'],
    ['(;FF[4][4]GM[4]SZ[15])', 'Expected one value'],
    ['(;FF[3]GM[4]SZ[15])', 'Expected SGF FF'],
    ['(;FF[4]GM[1]SZ[15])', 'Expected SGF FF'],
    ['(;FF[4]GM[4]SZ[13])', 'Unsupported SGF board size'],
    ['(;FF[4]GM[4]SZ[15]AB[cc])', 'setup stones'],
    ['(;FF[4]GM[4]SZ[15]AW[cc])', 'setup stones'],
    ['(;FF[4]GM[4]SZ[15]AE[cc])', 'setup stones'],
    ['(;FF[4]GM[4]SZ[15];B[];W[bb])', 'Invalid SGF move'],
    ['(;FF[4]GM[4]SZ[15];B[aa]W[bb])', 'Invalid SGF move'],
    ['(;FF[4]GM[4]SZ[15];W[bb])', 'alternate black and white'],
    ['(;FF[4]GM[4]SZ[15];B[zz])', 'out-of-bounds'],
    ['(;FF[4]GM[4]SZ[15];B[aa];W[aa])', 'occupied'],
  ])('rejects invalid or unsupported SGF input %s', (text, error) => {
    expect(() => importSGF(text)).toThrow(error)
  })
})

describe('record signature', () => {
  const sign = async (payload: string) => createHmac('sha256', 'local test key').update(payload).digest('hex')
  const verify = async (keyId: string, payload: string, signature: string) =>
    keyId === 'test-key' && signature === await sign(payload)

  it('verifies a signed record and detects modified commands, keys and invalid input', async () => {
    const signed = await signRecord(example().record(), 'test-key', sign)
    expect(await verifySignedRecord(signed, verify)).toBe(true)
    expect(await verifySignedRecord({ ...signed, keyId: 'other-key' }, verify)).toBe(false)
    expect(await verifySignedRecord({ ...signed, signature: '' }, verify)).toBe(false)
    expect(await verifySignedRecord({}, verify)).toBe(false)
    const commands: GameCommand[] = [{ type: 'place', actor: 'first', row: 1, col: 1, at: 9 }]
    expect(await verifySignedRecord({ ...signed, record: { ...signed.record, commands } }, verify)).toBe(false)
    commands.push({ type: 'place', actor: 'second', row: 1, col: 1, at: 10 })
    expect(await verifySignedRecord({ ...signed, record: { ...signed.record, commands } }, verify)).toBe(false)
    await expect(signRecord(signed.record, 'test-key', async () => '')).rejects.toThrow('Invalid signature envelope')
  })
})
