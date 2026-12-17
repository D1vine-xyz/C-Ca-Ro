import { Timeline } from '@caro/game-core'
import type { GameRecord } from '@caro/shared-types'

// The welcome replay and the starter challenge share one legal game.
const game = new Timeline()
function place(cell: string) {
  const row = Number(cell.slice(1)) - 1
  const col = cell.charCodeAt(0) - 65
  const actor = game.state.turn?.seat
  if (!actor || !game.dispatch({ type: 'place', actor, row, col, at: game.index + 1 }).ok) {
    throw new Error(`Invalid example move ${cell}`)
  }
}

'H8 H9 G9 I9 G8 I8 G6 G7 I7 F10 J6 J7 F7 F8 K5'.split(' ').forEach(place)
export const exampleRecord: GameRecord = game.record()
export const exampleWin = game.state

game.undo()
game.undo()
place('K5')
export const exampleDefence = game.state
