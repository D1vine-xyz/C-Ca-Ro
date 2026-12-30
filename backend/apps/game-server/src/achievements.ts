import type { FastifyInstance } from 'fastify'
import type { z } from 'zod'
import { achievementSchema, equipSchema } from '@caro/shared-types'
import { accountSession, sessionHash } from './accounts.js'
import type { Database } from './database.js'

type Equipment = z.infer<typeof equipSchema>
type Key = NonNullable<Equipment['title']>
const targets: Record<Key, number> = {
  first: 1, streak: 5, puzzles: 20, analyst: 10, duels: 50, days: 7, games: 100, elo: 2000,
}
const keys = Object.keys(targets) as Key[]

// Rank streaks skip casual matches. Each Vietnam calendar date counts only once.
// Subtracting later Elo deltas recovers each historical rating from the current one.
const progressSql = `
  DECLARE @me uniqueidentifier = ?
  ;WITH played AS (
    SELECT id,mode,endedAt,CASE WHEN winnerId=@me THEN 1 ELSE 0 END AS won,
      CASE WHEN firstPlayerId=@me THEN firstEloDelta ELSE secondEloDelta END AS delta
    FROM dbo.matches WHERE (firstPlayerId=@me OR secondPlayerId=@me) AND endReason<>'abandoned'
  ), ranked AS (
    SELECT won, SUM(1-won) OVER (ORDER BY endedAt,id ROWS UNBOUNDED PRECEDING) AS series,
      SUM(delta) OVER (ORDER BY endedAt DESC,id DESC ROWS UNBOUNDED PRECEDING) AS change
    FROM played WHERE mode='ranked'
  ), playedDays AS (
    SELECT CONVERT(date,DATEADD(hour,7,endedAt)) AS playedOn FROM played
    UNION SELECT puzzleDay FROM dbo.daily_puzzles WHERE userId=@me AND solvedAt IS NOT NULL
    UNION SELECT CONVERT(date,DATEADD(hour,7,solvedAt)) FROM dbo.solved_turn_duels WHERE userId=@me
  ), activeDays AS (
    SELECT DATEADD(day,-ROW_NUMBER() OVER (ORDER BY playedOn),playedOn) AS series FROM playedDays
  )
  SELECT
    (SELECT COUNT(*) FROM played WHERE won=1) AS [first],
    COALESCE((SELECT TOP (1) SUM(won) FROM ranked GROUP BY series ORDER BY SUM(won) DESC),0) AS streak,
    (SELECT COUNT(*) FROM dbo.daily_puzzles WHERE userId=@me AND solvedAt IS NOT NULL) AS puzzles,
    (SELECT COUNT(*) FROM dbo.match_reviews WHERE userId=@me) AS analyst,
    (SELECT COUNT(*) FROM dbo.solved_turn_duels WHERE userId=@me) AS duels,
    COALESCE((SELECT TOP (1) COUNT(*) FROM activeDays GROUP BY series ORDER BY COUNT(*) DESC),0) AS days,
    (SELECT COUNT(*) FROM played) AS games,
    eloRating - COALESCE((SELECT MIN(change) FROM ranked WHERE change<0),0) AS elo,
    username
  FROM dbo.users WHERE id=@me AND isGuest=0`

export async function achievements(db: Database, userId: string, requested?: Equipment) {
  const [progress] = await db.query<Record<Key, number> & { username: string }>(progressSql, userId)
  if (!progress) return null
  return db.transaction(async query => {
    const rows = await query<{ achievement: Key; isTitle: boolean; isFrame: boolean }>(
      'SELECT achievement,isTitle,isFrame FROM dbo.player_achievements WITH (UPDLOCK,HOLDLOCK) WHERE userId=?', userId)
    const awards = keys.map(id => {
      const target = targets[id]
      const count = Math.max(0, progress[id])
      const unlocked = rows.some(row => row.achievement === id) || count >= target
      return { id, target, count, unlocked }
    })
    for (const award of awards) {
      if (award.unlocked && !rows.some(row => row.achievement === award.id)) {
        await query('INSERT dbo.player_achievements(userId,achievement) VALUES (?,?)', userId, award.id)
      }
    }
    if (requested) {
      if ([requested.frame, requested.title].some(id => id && !awards.some(a => a.id === id && a.unlocked))) return null
      await query(`UPDATE dbo.player_achievements SET
        isTitle=CASE WHEN achievement=? THEN 1 ELSE 0 END,
        isFrame=CASE WHEN achievement=? THEN 1 ELSE 0 END WHERE userId=?`,
      requested.title ?? '', requested.frame ?? '', userId)
    }
    const equipment = requested ?? {
      title: rows.find(row => row.isTitle)?.achievement ?? null,
      frame: rows.find(row => row.isFrame)?.achievement ?? null,
    }
    return achievementSchema.parse({ username: progress.username, awards, ...equipment })
  })
}

export function achievementsRoutes(app: FastifyInstance, db: Database | undefined) {
  app.route({
    method: ['GET', 'PATCH'], url: '/api/caro/achievements',
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    async handler(request, reply) {
      reply.header('Cache-Control', 'private, no-store')
      const session = await accountSession(db, sessionHash(request.headers))
      if (!db || !session) return reply.code(401).send({ error: 'session-required' })
      const input = request.method === 'PATCH' ? equipSchema.safeParse(request.body) : null
      if (input && !input.success) return reply.code(400).send({ error: 'invalid-input' })
      const result = await achievements(db, session.user.id, input?.data)
      return result ?? reply.code(403).send({ error: 'locked-achievement' })
    },
  })
}
