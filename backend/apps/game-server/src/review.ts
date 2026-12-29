import { Worker } from 'node:worker_threads'
import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import type { GameRecord } from '@caro/shared-types'
import { matchIdSchema } from '@caro/shared-types/online'
import { accountSession, sessionHash } from './accounts.js'
import type { Database } from './database.js'
import { matchRecord } from './history.js'

const report = z.strictObject({
  grades: z.array(z.enum(['opening', 'forced', 'excellent', 'best', 'good', 'inaccurate', 'mistake', 'blunder', 'missed']))
    .min(1).max(1024),
})

function verify(record: GameRecord, grades: readonly string[]) {
  return new Promise<boolean>((resolve, reject) => {
    const worker = new Worker(new URL('../dist/review-worker.js', import.meta.url), { workerData: record })
    const timer = setTimeout(() => { void worker.terminate() }, 30_000)
    worker.once('message', (expected: string[]) =>
      resolve(expected.length === grades.length && expected.every((grade, index) => grades[index] === grade)))
    worker.once('error', reject)
    worker.once('exit', () => {
      clearTimeout(timer)
      reject(new Error('No review result'))
    })
  })
}

export function reviewRoutes(app: FastifyInstance, db: Database | undefined) {
  let workers = 0
  app.post('/api/caro/matches/:id/review', {
    config: { rateLimit: { max: 12, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const session = await accountSession(db, sessionHash(request.headers))
    if (!session || !db) return reply.code(401).send({ error: 'session-required' })
    const params = matchIdSchema.safeParse(request.params)
    const body = report.safeParse(request.body)
    if (!params.success || !body.success) return reply.code(400).send({ error: 'invalid-input' })
    const user = session.user.id
    const { id } = params.data
    const record = await matchRecord(db, user, id)
    if (!record) return reply.code(404).send({ error: 'match-missing' })
    const [done] = await db.query('SELECT 1 AS found FROM dbo.match_reviews WHERE userId=? AND matchId=?', user, id)
    if (done) return reply.code(204).send()
    if (workers >= 2) return reply.code(503).send({ error: 'busy' })
    workers++
    try {
      if (!await verify(record, body.data.grades)) return reply.code(422).send({ error: 'invalid-review' })
    } catch {
      return reply.code(503).send({ error: 'review-unavailable' })
    } finally { workers-- }
    await db.query(`
      DECLARE @me uniqueidentifier = ?, @game uniqueidentifier = ?
      INSERT INTO dbo.match_reviews (userId,matchId)
      SELECT @me,@game WHERE NOT EXISTS (
        SELECT 1 FROM dbo.match_reviews WITH (UPDLOCK,HOLDLOCK) WHERE userId=@me AND matchId=@game
      )`, user, id)
    return reply.code(204).send()
  })
}
