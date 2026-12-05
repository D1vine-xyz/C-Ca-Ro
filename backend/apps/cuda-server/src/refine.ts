import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { replay } from '@caro/game-core'
import { search } from '@caro/ai-engine'
import type { SearchResult } from '@caro/ai-engine'
import type { AiRequest } from '@caro/ai-engine/protocol'
import type { CudaRefinement } from '@caro/ai-engine/cuda'

interface Job extends CudaRefinement {
  record: AiRequest['record']
  deadline: number
}

export function refineInWorker(record: AiRequest['record'], request: CudaRefinement): Promise<SearchResult> {
  const job: Job = { ...request, record, deadline: Date.now() + request.timeBudgetMs }
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: job })
    worker.once('error', reject)
    worker.once('message', (result: SearchResult) => resolve(result))
    worker.once('exit', code => reject(new Error('Search worker exited before replying (' + code + ')')))
  })
}

if (!isMainThread && parentPort) {
  const { record, deadline, difficulty, root } = workerData as Job
  const game = replay(record)
  parentPort.postMessage(search(game, { difficulty, timeBudgetMs: Math.max(1, deadline - Date.now()) }, root))
}
