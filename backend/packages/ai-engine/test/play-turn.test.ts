import { describe, expect, it } from 'vitest'
import { defaultConfig, Timeline } from '@caro/game-core'
import { difficulties } from '../src/levels.js'
import type { Difficulty } from '../src/levels.js'
import { playBotTurn } from '../src/play-turn.js'
import { search } from '../src/search.js'
import { fromMoves } from '../bench/fixtures.ts'

const first = { type: 'place', row: 14, col: 14 } as const
const second = { type: 'place', row: 14, col: 13 } as const
const hints = [first, second].map(point => ({ ...point, score: 1, estimatedWinChance: 0.5 }))

describe('opponent difficulty adjustment', () => {
  it('gives each colour an extra easier turn after the opening, with more room at casual', async () => {
    const expected = { novice:'novice', casual:'casual', tactical:'casual', master:'tactical', grandmaster:'master' } as const
    for (const level of difficulties) {
      const counts = [[0,0,0], [0,0,0]]
      const game = new Timeline()
      for (let ply = 0; ply < 64; ply++) {
        const side = ply % 2
        let played: Difficulty = level
        const pick = await playBotTurn(game.state, level, async difficulty => {
          played = difficulty
          return { action: first, hints }
        })
        if (played !== level || pick?.type === 'place' && pick.col === second.col) {
          expect(ply).toBeGreaterThanOrEqual(4)
          expect(played).toBe(expected[level])
          const block = Math.floor((ply-4)/20)
          counts[side]![block] = counts[side]![block]! + 1
        }
        const i = Math.floor(ply / 2)
        const placed = game.dispatch({type:'place', actor:game.state.turn!.seat,
          row:2*Math.floor(i/7)+side, col:2*(i%7)+side, at:ply+1})
        expect(placed.ok).toBe(true)
      }
      const expectedCount = level === 'casual' ? 4 : 3
      expect(counts).toEqual([Array(3).fill(expectedCount), Array(3).fill(expectedCount)])
    }
  })

  it('preserves an immediate win and the only legal defence on easier turns', async () => {
    const black = [[4,3],[8,8],[11,10],[12,12]] as const
    const white = [[4,4],[4,5],[4,6],[4,7]] as const
    for (const ours of [black, [...black,[10,1] as const]]) {
      let sampled = false
      for (let seed = 0; seed < 128 && !sampled; seed++) {
        const state = fromMoves(ours,white,{...defaultConfig,rules:{kind:'freestyle'},randomSeed:seed}).state
        await playBotTurn(state,'tactical',async difficulty => {
          sampled = difficulty === 'casual'
          return { action:first }
        })
        if (sampled) {
          for (const level of ['novice','casual','tactical'] as const) {
            const move = await playBotTurn(state,level,async difficulty => search(state,{difficulty}))
            expect(move).toEqual({ type:'place',row:4,col:8 })
          }
        }
      }
      expect(sampled).toBe(true)
    }
  })
})
