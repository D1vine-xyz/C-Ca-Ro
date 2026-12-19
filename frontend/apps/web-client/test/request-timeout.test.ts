import { afterEach, expect, it, vi } from 'vitest'
import { withRequestTimeout } from '../src/request-timeout'

const pending = (signal: AbortSignal) => new Promise<never>((_, reject) => {
  signal.addEventListener('abort', () => reject(signal.reason), { once: true })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('loads a session without AbortSignal.any and releases resources', async () => {
  vi.useFakeTimers()
  const parent = new AbortController()
  const remove = vi.spyOn(parent.signal, 'removeEventListener')
  await expect(withRequestTimeout(parent.signal, 5000, async signal => !signal.aborted)).resolves.toBe(true)
  expect(remove).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it('aborts a pending request on timeout without cancelling the next check', async () => {
  vi.useFakeTimers()
  const parent = new AbortController()
  const request = withRequestTimeout(parent.signal, 5000, pending)
  vi.advanceTimersByTime(5000)
  await expect(request).rejects.toMatchObject({ name: 'TimeoutError' })
  expect(parent.signal.aborted).toBe(false)
})

it('propagates cancellation before or during a request', async () => {
  const parent = new AbortController()
  const request = withRequestTimeout(parent.signal, 5000, pending)
  parent.abort()
  await expect(request).rejects.toMatchObject({ name: 'AbortError' })
  const run = vi.fn(pending)
  await expect(withRequestTimeout(parent.signal, 5000, run)).rejects.toMatchObject({ name: 'AbortError' })
  expect(run).not.toHaveBeenCalled()
})
