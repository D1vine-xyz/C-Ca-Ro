import { performance } from 'node:perf_hooks'
import { difficulties, search } from '@caro/ai-engine'
import { defensiveFixtures, isAnswer, quietMiddle } from './fixtures.ts'

const repetitions = Number(process.argv[2] ?? 1)
if (!Number.isSafeInteger(repetitions) || repetitions < 1 || repetitions > 25) {
  throw new RangeError('repetitions must be an integer from 1 to 25')
}

const summary = difficulties.map((difficulty) => {
  let correct = 0
  const samples: number[] = []
  const depths: number[] = []
  const nodes: number[] = []
  for (let run = 0; run < repetitions; run += 1) {
    for (const fixture of [...defensiveFixtures, { state: quietMiddle, answers: null }]) {
      const result = search(fixture.state, { difficulty, now: () => performance.now(), randomSeed: run })
      samples.push(result.elapsedMs)
      depths.push(result.depth)
      nodes.push(result.nodes)
      if (fixture.answers && result.action?.type === 'place' && isAnswer(result.action, fixture.answers)) correct += 1
    }
  }
  const defensiveCount = repetitions * defensiveFixtures.length
  const mean = (values: readonly number[]) => values.reduce((total, value) => total + value, 0) / values.length
  const sorted = [...samples].sort((left, right) => left - right)
  return {
    difficulty,
    samples: samples.length,
    meanMs: mean(samples).toFixed(1),
    p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1]!.toFixed(1),
    meanDepth: mean(depths).toFixed(1),
    meanNodes: Math.round(mean(nodes)),
    defense: correct + '/' + defensiveCount,
  }
})
console.table(summary)
