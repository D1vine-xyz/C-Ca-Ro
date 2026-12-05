import type { GameState } from '@caro/game-core'
import type { Rules } from '@caro/shared-types'
import { levels } from './levels.js'
import type { Difficulty } from './levels.js'
import type { Ordered } from './order.js'
import { orderMoves } from './order.js'
import { SearchPosition } from './position.js'
import { search } from './search.js'
import type { Hint, SearchResult } from './search.js'

const maxCells = 65_536
const gpuMate = 1_000_000
export type CudaJob = Readonly<{
  height: number; width: number; index: number; stone: 1 | 2; flags: number; cells: readonly number[];
}>
export interface CudaRanking {
  readonly scores: readonly number[]
  readonly gpuMs: number
}
export type CudaRanker = (jobs: readonly CudaJob[]) => Promise<CudaRanking>

export class CudaBoardError extends Error {
  override readonly name = 'CudaBoardError'
}

function options(rules: Rules, expanding: boolean, inspectReplies: boolean): number {
  const caro = rules.kind === 'caro-vietnamese'
  const overline = rules.kind === 'freestyle' || (caro && rules.overline)
  return (overline ? 1 : 0) | (caro ? 2 : 0) | (caro && rules.edgeBlocks ? 4 : 0)
    | (inspectReplies ? 8 : 0) | (expanding ? 16 : 0)
}

export interface CudaRefinement {
  difficulty: Difficulty
  timeBudgetMs: number
  root: Ordered
}

export async function searchCuda(state: GameState, difficulty: Difficulty, rank: CudaRanker, now: () => number,
  refine?: (request: CudaRefinement) => Promise<SearchResult>): Promise<SearchResult> {
  const started = now()
  const stone = state.turn?.stone
  // A terminal match or Swap2 color choice has no placement to evaluate.
  if (!stone) return search(state, { difficulty, now })
  if (state.board.bounds.width * state.board.bounds.height > maxCells) {
    throw new CudaBoardError('CUDA supports at most 65,536 board cells per candidate')
  }
  const { moves, forcedLoss } = orderMoves(
    new SearchPosition(state), stone, difficulty !== 'novice' && state.phase === 'playing', () => {},
    difficulty === 'novice' ? state.config.randomSeed : undefined,
  )
  if (moves.length === 0) {
    return {
      action: null, hints: [], heatmap: [], depth: 0, nodes: 0, cacheHits: 0, proofAttempts: 0,
      elapsedMs: Math.max(0, now() - started), source: 'terminal', stop: 'completed', forcedWin: false,
    }
  }

  const candidates = moves.filter(({ point }) => point.bounds.width * point.bounds.height <= maxCells)
    .slice(0, levels[difficulty].width)
  if (candidates.length === 0) throw new CudaBoardError('CUDA board would exceed 65,536 cells')
  const inspectReplies = difficulty !== 'novice' && state.phase === 'playing'
  const flags = options(state.config.rules, state.board.expanding, inspectReplies)
  const jobs = candidates.map(({ point }): CudaJob => {
    const placed = state.board.place(point, stone, state.config.rules)
    if (!placed.ok) throw new Error('Invalid ordered CUDA candidate')
    const { width, height, minRow, minCol } = placed.board.bounds
    return {
      width, height, flags, stone, index: (point.row - minRow) * width + point.col - minCol,
      cells: Array.from(placed.board.toCells()),
    }
  })

  const result = await rank(jobs)
  if (result.scores.length !== jobs.length || result.scores.some((score) => !Number.isInteger(score))
      || !Number.isFinite(result.gpuMs) || result.gpuMs < 0) {
    throw new Error('Invalid CUDA ranking')
  }

  const choices = candidates.map((candidate, index) => {
    const nativeScore = result.scores[index]!
    const forced = candidate.attack.win || forcedLoss
    const ordinary = difficulty === 'novice' ? candidate.priority + Math.max(-300, Math.min(300, nativeScore))
      : nativeScore * 4 + candidate.priority * .12
    const score = forced ? (candidate.attack.win ? gpuMate : -gpuMate) : ordinary
    const hint: Hint = {
      row: candidate.point.row, col: candidate.point.col, score,
      estimatedWinChance: forced ? Number(candidate.attack.win) : 1 / (1 + Math.exp(-score / 4000)),
    }
    return { candidate, hint }
  }).sort((left, right) => right.hint.score - left.hint.score || right.candidate.priority - left.candidate.priority)

  if (levels[difficulty].threatDepth > 0 && state.phase === 'playing') {
    const timeBudgetMs = Math.max(1, levels[difficulty].timeBudgetMs - (now() - started))
    const root = { moves: choices.map(choice => choice.candidate), forcedLoss }
    const deep = refine ? await refine({ difficulty, timeBudgetMs, root })
      : search(state, { difficulty, timeBudgetMs, now }, root)
    if (deep.source !== 'fallback') return {
      ...deep, source: 'cuda', nodes: jobs.length + deep.nodes, gpuMs: result.gpuMs,
      elapsedMs: Math.max(0, now() - started),
    }
  }
  const best = choices[0]!
  const heatmap = choices.map(({ hint }) => hint)
  return {
    action: { type: 'place', row: best.hint.row, col: best.hint.col },
    hints: heatmap.slice(0, 3), heatmap,
    depth: inspectReplies ? 2 : 1, nodes: jobs.length, cacheHits: 0, proofAttempts: 0,
    elapsedMs: Math.max(0, now() - started), gpuMs: result.gpuMs,
    source: 'cuda', stop: 'completed', forcedWin: best.candidate.attack.win,
  }
}
