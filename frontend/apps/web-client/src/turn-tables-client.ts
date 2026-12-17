import type { Point } from '@caro/game-core'
import type { GameRecord } from '@caro/shared-types'
import type { TurnAttempt, TurnPuzzle } from '@caro/ai-engine/turn-tables'
import TurnWorker from './turn-tables.worker.ts?worker'

export type TurnLesson = TurnPuzzle & {
  history: { record: GameRecord; threats: Point[] } | null
}
export type TurnTask =
  | { action: 'find' | 'inspect'; record: GameRecord }
  | { action: 'try'; record: GameRecord; point: Point }

type Reply = { action: 'lesson'; value: TurnLesson | null } | { action: 'attempt'; value: TurnAttempt | null }

async function run(task: TurnTask, signal: AbortSignal): Promise<Reply> {
  signal.throwIfAborted()
  const worker = new TurnWorker()
  let timeout: ReturnType<typeof setTimeout> | undefined
  let abort: () => void = () => {}
  try {
    return await new Promise<Reply>((resolve, reject) => {
      abort = () => reject(new DOMException('Analysis stopped', 'AbortError'))
      signal.addEventListener('abort', abort, { once: true })
      timeout = setTimeout(() => reject(new Error('Analysis timed out')), 5000)
      worker.onmessage = (event: MessageEvent<Reply>) => resolve(event.data)
      worker.onmessageerror = () => reject(new Error('Invalid analysis response'))
      worker.onerror = event => { event.preventDefault(); reject(new Error('Analysis unavailable')) }
      worker.postMessage(task)
    })
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
    worker.terminate()
  }
}

export async function findInWorker(record: GameRecord, signal: AbortSignal, inspect = false): Promise<TurnLesson | null> {
  const reply = await run({ action: inspect ? 'inspect' : 'find', record }, signal)
  if (reply.action !== 'lesson') throw new Error('Invalid lesson response')
  return reply.value
}

export async function tryInWorker(record: GameRecord, point: Point, signal: AbortSignal): Promise<TurnAttempt> {
  const reply = await run({ action: 'try', record, point }, signal)
  if (reply.action !== 'attempt' || !reply.value) throw new Error('Invalid move')
  return reply.value
}
