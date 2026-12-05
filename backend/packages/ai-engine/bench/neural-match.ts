import { Timeline } from '@caro/game-core'
import type { Seat } from '@caro/shared-types'
import { difficulties, playBotTurn, search } from '@caro/ai-engine'
import type { Difficulty } from '@caro/ai-engine'
import { neuralReply, neuralRule } from '@caro/ai-engine/neural'
import { createNeuralEngine } from '@caro/ai-engine/neural-server'

const engine = createNeuralEngine()
const ladder = process.argv.includes('--ladder')
const pairs: [Difficulty, Difficulty][] = ladder
  ? difficulties.slice(1).map((level, i) => [difficulties[i]!, level])
  : [['master', 'master'], ['grandmaster', 'grandmaster']]

try {
  for (const [opponent, challenger] of pairs) {
    for (const challengerSeat of ['first', 'second'] as const) {
      const game = new Timeline()
      for (const [row, col] of [[7,7], [7,8], [8,8]] as const) {
        const result = game.dispatch({ type: 'place', actor: game.state.turn!.seat, row, col, at: game.length + 1 })
        if (!result.ok) throw new Error(result.error)
      }
      while (game.state.turn) {
        const actor: Seat = game.state.turn.seat
        const difficulty = actor === challengerSeat ? challenger : opponent
        const action = await playBotTurn(game.state, difficulty, async level => {
          if ((ladder || actor === challengerSeat) && neuralRule(game.state, level) !== null) {
            const result = await engine.respond({ requestId: String(game.length), record: game.record(), difficulty: level })
            if (result.status !== 200) throw new Error(JSON.stringify(result.body))
            return neuralReply.parse(result.body)
          }
          return search(game.state, { difficulty: level })
        })
        if (!action) throw new Error('Missing move')
        const next = game.dispatch({ ...action, actor, at: game.length + 1 })
        if (!next.ok) throw new Error(next.error)
      }
      const outcome = game.state.outcome
      const result = outcome?.kind === 'win' ? (outcome.winner === challengerSeat ? 'win' : 'loss') : 'draw'
      console.log(JSON.stringify({ challenger, opponent, challengerSeat, moves: game.length, result }))
    }
  }
} finally {
  engine.close()
}
