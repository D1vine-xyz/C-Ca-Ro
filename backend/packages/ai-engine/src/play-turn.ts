import type { GameState } from '@caro/game-core'
import type { Difficulty } from './levels.js'
import type { AiAction, Hint } from './search.js'

type Decision = { action: AiAction | null; hints?: readonly Hint[]; forcedWin?: boolean }

function isPracticeTurn(state: GameState, level: Difficulty): boolean {
  if (state.phase !== 'playing' || !state.turn?.stone || state.moves.length < 4) return false
  // Keep the two seeded slots and add breathing room midway between them.
  const turn = Math.floor((state.moves.length - 4) / 2)
  const block = Math.floor(turn / 10)
  let key = state.config.randomSeed ^ Math.imul(block + 1, 0x9e3779b1) ^ Math.imul(state.turn.stone, 0x85ebca6b)
  key = Math.imul(key ^ (key >>> 16), 0x7feb352d)
  key = Math.imul(key ^ (key >>> 15), 0x846ca68b)
  const roll = (key ^ (key >>> 16)) >>> 0
  const first = roll % 10
  const gap = 4 + ((roll >>> 16) % 3)
  const offset = (turn + 10 - first) % 10
  return offset === 0 || offset === gap || offset === Math.floor((gap + 10) / 2)
    || (level === 'casual' && offset === Math.floor(gap / 2))
}

const easierLevel = { novice: 'novice', casual: 'casual', tactical: 'casual', master: 'tactical', grandmaster: 'master' } as const

export async function playBotTurn(state: GameState, level: Difficulty, choose: (difficulty: Difficulty) => Promise<Decision>): Promise<AiAction | null> {
  const practice = isPracticeTurn(state, level)
  const result = await choose(practice ? easierLevel[level] : level)
  if (!practice || (level !== 'novice' && level !== 'casual') || result.action?.type !== 'place' || result.forcedWin)
    return result.action

  // Root candidates have already been filtered for compulsory blocks by the engine.
  const alternative = result.hints?.[1]
  if (!alternative || alternative.estimatedWinChance === 0 || result.hints?.[0]?.estimatedWinChance === 1) return result.action
  return { type: 'place', row: alternative.row, col: alternative.col }
}
