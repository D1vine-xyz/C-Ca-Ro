import { describe, expect, it } from 'vitest'
import { defaultConfig, Timeline } from '@caro/game-core'
import { neuralRule, neuralReply } from '../src/neural.js'
import { createNeuralEngine } from '../src/neural-server.js'
import { fromMoves } from '../bench/fixtures.ts'

describe('AlphaGomoku routing', () => {
  it('selects a trained board and rule only for the three upper levels', () => {
    const game = new Timeline().state
    expect(neuralRule(game,'novice')).toBeNull()
    expect(neuralRule(game,'casual')).toBeNull()
    expect(neuralRule(game,'tactical')).toBe(9)
    expect(neuralRule(game,'master')).toBe(9)
    expect(neuralRule(game,'grandmaster')).toBe(9)
    const state = (config: Partial<typeof defaultConfig>) => new Timeline({...defaultConfig,...config}).state
    expect(neuralRule(state({rules:{kind:'caro-vietnamese',overline:true,edgeBlocks:false}}),'master')).toBe(8)
    expect(neuralRule(state({rules:{kind:'caro-vietnamese',overline:false,edgeBlocks:true}}),'master')).toBeNull()
    expect(neuralRule(state({board:{kind:'fixed',size:19}}),'master')).toBeNull()
    expect(neuralRule(state({rules:{kind:'freestyle'},board:{kind:'fixed',size:20}}),'master')).toBe(0)
    expect(neuralRule(state({rules:{kind:'swap2'}}),'grandmaster')).toBeNull()
  })
  it.runIf(process.env.CARO_TEST_NEURAL === '1')('blocks the only winning cell and finds a win as the other colour', async () => {
    const engine = createNeuralEngine()
    const black = [[4,3],[8,8],[11,10],[12,12]] as const
    const white = [[4,4],[4,5],[4,6],[4,7]] as const
    const positions = [fromMoves(black,white),fromMoves([...black,[10,1]],white)]
    try {
      for (const position of positions) {
        const result = await engine.respond({requestId:'check',difficulty:'grandmaster',record:position.record()})
        expect(result.status).toBe(200)
        expect(neuralReply.parse(result.body).action).toEqual({type:'place',row:4,col:8})
      }
    } finally { engine.close() }
  }, 30_000)
})
