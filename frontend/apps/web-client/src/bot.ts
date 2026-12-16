import type { GameState } from '@caro/game-core'
import type { GameRecord } from '@caro/shared-types'
import type { Difficulty, SearchResult } from '@caro/ai-engine'
import { neuralReply, neuralRule } from '@caro/ai-engine/neural'
import { aiResponseSchema } from '@caro/ai-engine/protocol'
import type { AiRequest } from '@caro/ai-engine/protocol'
import { runAiInWorker } from '@caro/ai-engine/worker-client'
import { nativeApp } from './mobile-server'
import BundledWorker from './caro-ai.worker.ts?worker&inline'

export const useCuda = document.documentElement.dataset.caroCompute === 'cuda'

export class CudaSearchError extends Error {}

export async function runSearch(record: GameRecord, difficulty: Difficulty, signal: AbortSignal): Promise<SearchResult> {
  signal.throwIfAborted()
  const request: AiRequest = { requestId: String(performance.now()), record, difficulty }
  if (useCuda) {
    const controller = new AbortController()
    const cancel = () => controller.abort()
    if (signal.aborted) cancel()
    else signal.addEventListener('abort', cancel, { once: true })
    const timer = window.setTimeout(cancel, 12_000)
    try {
      const response = await fetch('./__caro/cuda', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
        signal: controller.signal,
      })
      if (response.status === 422) throw new CudaSearchError('Bàn cờ vượt giới hạn của chế độ CUDA.')
      if (!response.ok) throw new Error('CUDA request failed')
      const parsed = aiResponseSchema.parse(await response.json() as unknown)
      if (parsed.type !== 'result' || parsed.requestId !== request.requestId
          || (parsed.result.action?.type === 'place' && (parsed.result.source !== 'cuda' || parsed.result.gpuMs === undefined))) {
        throw new Error('CUDA result was not confirmed')
      }
      return parsed.result
    } catch (error) {
      if (signal.aborted || error instanceof CudaSearchError) throw error
      throw new CudaSearchError('CUDA chưa phản hồi. Kiểm tra máy chủ cục bộ rồi thử lại.')
    } finally {
      window.clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
    }
  }
  // Plain HTTP on a LAN has no service worker. Include the worker in the loaded web bundle.
  // Capacitor packages its own worker file and can load it without a network.
  const worker = import.meta.env.MODE === 'production'
    ? new BundledWorker()
    : new Worker(new URL('./caro-ai.worker.ts', import.meta.url), { type: 'module' })
  return runAiInWorker(worker, request, signal)
}

export async function neuralAction(game: GameState, record: GameRecord, difficulty: Difficulty, signal: AbortSignal) {
  if (nativeApp || neuralRule(game, difficulty) === null) return null
  signal.throwIfAborted()
  const request: AiRequest = { requestId: String(performance.now()), difficulty, record }
  let response: Response
  try {
    response = await fetch('./api/caro/neural-move', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    })
  } catch (error) {
    if (signal.aborted) throw error
    return null
  }
  if ([404,405,422,503].includes(response.status) || response.headers.get('Content-Type')?.includes('text/html')) return null
  if (!response.ok) throw new CudaSearchError(response.status === 429 ? 'GPU đang bận. Thử lại nước này.' : 'AlphaGomoku chưa trả được nước đi.')
  const result = neuralReply.parse(await response.json() as unknown)
  if (result.requestId !== request.requestId || !game.board.contains(result.action.row,result.action.col)
      || game.board.stoneAt(result.action.row,result.action.col) !== 0) throw new Error('Invalid neural move')
  return result.action
}
