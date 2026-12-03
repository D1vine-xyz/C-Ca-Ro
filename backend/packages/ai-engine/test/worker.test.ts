import { Worker as Thread } from 'node:worker_threads'
import { describe, expect, it, vi } from 'vitest'
import { Timeline } from '@caro/game-core'
import { aiResponseSchema, handleAiRequest } from '../src/protocol.js'
import type { AiRequest } from '../src/protocol.js'
import { runAiInWorker } from '../src/worker-client.js'

const request: AiRequest = {
  requestId: 'unit-worker', record: new Timeline().record(), difficulty: 'novice',
}

class TestWorker extends EventTarget {
  private readonly thread: Thread
  stopped: Promise<number> | undefined

  constructor() {
    super()
    const entry = new URL('../dist/worker.js', import.meta.url).href
    this.thread = new Thread(`
      const { parentPort, workerData } = require('node:worker_threads');
      globalThis.self = {
        addEventListener: (_name, listener) => parentPort.on('message', data => listener({data})),
        postMessage: result => parentPort.postMessage(result)
      };
      import(workerData).catch(error => { throw error; });
    `, { eval: true, workerData: entry })
    this.thread.on('message', (data: unknown) => this.dispatchEvent(new MessageEvent('message', { data })))
    this.thread.on('error', () => this.dispatchEvent(new Event('error', { cancelable: true })))
  }

  postMessage(data: unknown): void {
    this.thread.postMessage(data)
  }

  terminate(): void {
    this.stopped ??= this.thread.terminate()
  }

  asWorker(): Worker {
    return this as unknown as Worker
  }
}

describe('worker protocol', () => {
  it('validates envelopes, replays moves, and returns safe error responses', () => {
    expect(handleAiRequest(null, () => 0)).toEqual({ type: 'error', requestId: null, code: 'invalid-request' })
    expect(handleAiRequest({ ...request, difficulty: 'easy' }, () => 0)).toEqual({
      type: 'error', requestId: request.requestId, code: 'invalid-request',
    })
    const record = {
      ...request.record,
      commands: [{ type: 'place', actor: 'second', row: 7, col: 7, at: 1 }],
    }
    expect(handleAiRequest({ ...request, record }, () => 0)).toEqual({
      type: 'error', requestId: request.requestId, code: 'invalid-record',
    })
    expect(aiResponseSchema.safeParse(handleAiRequest(request, () => 0)).success).toBe(true)
    expect(aiResponseSchema.safeParse({ type: 'result', requestId: 'x', result: { depth: Infinity } }).success).toBe(false)
  })

  it('runs the built worker entry on a separate thread and cleans up', async () => {
    const worker = new TestWorker()
    try {
      const result = await runAiInWorker(worker.asWorker(), request)
      expect(result.action).toEqual({ type: 'place', row: 7, col: 7 })
      expect(worker.stopped).toBeInstanceOf(Promise)
    } finally {
      worker.terminate()
      await worker.stopped
    }
  })

  it('terminates an in-flight worker when the caller aborts', async () => {
    const worker = new TestWorker()
    try {
      const controller = new AbortController()
      const pending = runAiInWorker(worker.asWorker(), request, controller.signal)
      controller.abort()
      await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
      expect(worker.stopped).toBeInstanceOf(Promise)
    } finally {
      worker.terminate()
      await worker.stopped
    }
  })

  it('terminates a stalled worker and rejects when the deadline expires', async () => {
    const worker = new TestWorker()
    vi.spyOn(worker, 'postMessage').mockImplementation(() => {})
    vi.useFakeTimers()
    try {
      const result = expect(runAiInWorker(worker.asWorker(), request)).rejects.toMatchObject({ code: 'worker-timeout' })
      await vi.advanceTimersByTimeAsync(12_000)
      await result
      expect(worker.stopped).toBeInstanceOf(Promise)
    } finally {
      vi.useRealTimers()
      worker.terminate()
      await worker.stopped
    }
  })
})
