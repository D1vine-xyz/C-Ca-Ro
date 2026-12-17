import { expect, it } from 'vitest'
import { Timeline } from '@caro/game-core'
import { findTurnPuzzle, inspectTurnPosition } from '@caro/ai-engine/turn-tables'
import { challengeToken, challengeUrl, encodeChallenge, decodeRecord } from '../src/challenge-link'

it('shares only the playable prefix, never the answer, room or identity', async () => {
  const game = new Timeline()
  for (const [i, cell] of 'H8 E4 J9 E5 H10 E6 K5 E7 M12 E8'.split(' ').entries()) {
    game.dispatch({type: 'place', actor: i % 2 ? 'second' : 'first', at: i + 1,
      row: Number(cell.slice(1)) - 1, col: cell.charCodeAt(0) - 65})
  }
  const puzzle = findTurnPuzzle(game.record())!
  const hash = 'turn.' + await encodeChallenge(puzzle.prefix)
  const url = challengeUrl('https://example.org/?room=SECRET#private', hash)
  expect(url.href).not.toMatch(/SECRET|private/)
  const decoded = await decodeRecord(challengeToken(url.hash)!.slice(5))
  expect(decoded).toEqual({...game.record(), commands: game.record().commands.slice(0, 6)})
  expect(inspectTurnPosition(decoded)?.solutions).toEqual(puzzle.solutions)
  expect(game.state.moves).toHaveLength(10)
})

it('rejects malformed, too long and non-game payloads', async () => {
  for (const value of ['!!', 'X'.repeat(16_001), 'eJyrrgUAAXUA+Q']) {
    await expect(decodeRecord(value)).rejects.toThrow()
  }
})
