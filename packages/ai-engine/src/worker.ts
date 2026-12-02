/// <reference lib="webworker" />
import { handleAiRequest } from './protocol.js'

const worker = self as DedicatedWorkerGlobalScope

worker.addEventListener('message', (event: MessageEvent<unknown>) => {
  worker.postMessage(handleAiRequest(event.data, () => performance.now()))
})
