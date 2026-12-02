import { describe, expect, it } from 'vitest'
import { createGame } from '@caro/game-core'
import { defensiveFixtures, isAnswer } from '../bench/fixtures.ts'
import { searchCuda } from '../src/cuda-search.js'

describe('CUDA search', () => {
  it('passes board snapshots to the ranker and uses the returned scores for the legal opening', async () => {
    let evaluated = 0
    const result = await searchCuda(createGame(), 'casual', async (jobs) => {
      const job = jobs[0]!
      expect(job.cells[job.index]).toBe(1)
      expect(job.cells).toHaveLength(225)
      expect(job.flags & 8).toBe(8)
      evaluated += jobs.length
      return { scores: jobs.map(() => 510), gpuMs: 0.12 }
    }, () => 0)
    expect(evaluated).toBe(1)
    expect(result).toMatchObject({ source: 'cuda', gpuMs: 0.12, action: { type: 'place', row: 7, col: 7 } })
  })

  it('lets the batch rank legal choices without overriding mandatory defense', async () => {
    for (const fixture of defensiveFixtures) {
      const result = await searchCuda(fixture.state, 'casual', async (jobs) => ({
        scores: jobs.map((_, index) => index * 10_000), gpuMs: 0.03,
      }), () => 0)
      expect(result.action?.type, fixture.name).toBe('place')
      if (result.action?.type === 'place') expect(isAnswer(result.action, fixture.answers), fixture.name).toBe(true)
    }
  })

  it('propagates device errors and rejects malformed score batches', async () => {
    const state = createGame()
    await expect(searchCuda(state, 'casual', async () => { throw new Error('No CUDA device') }, () => 0))
      .rejects.toThrow('No CUDA device')
    await expect(searchCuda(state, 'casual', async () => ({ scores: [], gpuMs: 0 }), () => 0))
      .rejects.toThrow('Invalid CUDA ranking')
  })
})
