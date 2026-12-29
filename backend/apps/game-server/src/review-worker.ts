import { parentPort, workerData } from 'node:worker_threads'
import { reviewGame } from '@caro/ai-engine/review'
import { gameRecordSchema } from '@caro/shared-types'

const record = gameRecordSchema.parse(workerData)
parentPort?.postMessage(reviewGame(record).map(item => item.grade))
