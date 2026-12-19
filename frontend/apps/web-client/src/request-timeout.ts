// Android WebView 113 lacks AbortSignal.any. Keep both cancellation paths
// alive through response decoding, then release the timer and parent listener.
export async function withRequestTimeout<T>(
  parent: AbortSignal, ms: number, run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  parent.throwIfAborted()
  const controller = new AbortController()
  const cancel = () => controller.abort(parent.reason)
  parent.addEventListener('abort', cancel, { once: true })
  const timer = setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), ms)
  try {
    return await run(controller.signal)
  } finally {
    clearTimeout(timer)
    parent.removeEventListener('abort', cancel)
  }
}
