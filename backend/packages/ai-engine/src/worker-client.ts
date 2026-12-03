/// <reference lib="webworker" />
import { aiResponseSchema } from './protocol.js'
import type { AiErrorCode, AiRequest } from './protocol.js'
import type { SearchResult } from './search.js'

export class AiWorkerError extends Error {
  override readonly name = 'AiWorkerError'

  constructor(readonly code: AiErrorCode | 'worker-failed' | 'invalid-response' | 'worker-timeout') {
    super(code)
  }
}

// A fresh dedicated worker belongs to this job and is terminated on every exit path.
export function runAiInWorker(worker: Worker, request: AiRequest, signal?: AbortSignal): Promise<SearchResult> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const close = (): void => {
      clearTimeout(timer)
      worker.terminate()
      signal?.removeEventListener('abort', onAbort)
      worker.removeEventListener('message', onMessage)
      worker.removeEventListener('messageerror', onInvalidMessage)
      worker.removeEventListener('error', onError)
    }
    const onAbort = (): void => {
      close()
      reject(new DOMException('AI search aborted', 'AbortError'))
    }
    const onInvalidMessage = (): void => {
      close()
      reject(new AiWorkerError('invalid-response'))
    }
    const onError = (event: ErrorEvent): void => {
      event.preventDefault()
      close()
      reject(new AiWorkerError('worker-failed'))
    }
    const onMessage = (event: MessageEvent<unknown>): void => {
      const parsed = aiResponseSchema.safeParse(event.data)
      if (!parsed.success) {
        onInvalidMessage()
        return
      }
      const response = parsed.data
      if (response.requestId !== null && response.requestId !== request.requestId) return
      close()
      if (response.type === 'error') reject(new AiWorkerError(response.code))
      else resolve(response.result)
    }
    if (signal?.aborted) {
      onAbort()
      return
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    worker.addEventListener('message', onMessage)
    worker.addEventListener('messageerror', onInvalidMessage)
    worker.addEventListener('error', onError)
    timer = setTimeout(() => {
      close()
      reject(new AiWorkerError('worker-timeout'))
    }, 12_000)
    try {
      worker.postMessage(request)
    } catch (error) {
      close()
      reject(error)
    }
  })
}
