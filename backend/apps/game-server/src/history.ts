import type { FastifyInstance } from 'fastify'
import { gameRecordSchema } from '@caro/shared-types'
import { historyQuerySchema, historyPageSchema, matchIdSchema, playerStatsSchema, statsQuerySchema } from '@caro/shared-types/online'
import type { HistoryItem, PlayerStats, StatsQuery } from '@caro/shared-types/online'
import { accountSession, sessionHash } from './accounts.js'
import type { Database } from './database.js'

export async function matchPage(db: Database, userId: string, before?: string) {
  const rows = await db.query<HistoryItem>(`
    DECLARE @me uniqueidentifier = ?, @cursor uniqueidentifier = NULLIF(?, '')
    DECLARE @until datetime2(3) = (SELECT endedAt FROM dbo.matches
      WHERE id = @cursor AND (firstPlayerId = @me OR secondPlayerId = @me))
    SELECT TOP (11) LOWER(CONVERT(char(36),m.id)) AS id, m.mode, u.username AS opponent,
      CASE WHEN m.firstPlayerId = @me THEN 'first' ELSE 'second' END AS seat,
      CONVERT(varchar(23),m.endedAt,126) + 'Z' AS endedAt,
      CASE WHEN m.endReason = 'abandoned' THEN 'abandoned' WHEN m.winnerId IS NULL THEN 'draw'
        WHEN m.winnerId = @me THEN 'win' ELSE 'loss' END AS outcome,
      CASE WHEN m.firstPlayerId = @me THEN m.firstEloDelta ELSE m.secondEloDelta END AS delta
    FROM dbo.matches m JOIN dbo.users u ON u.id =
      CASE WHEN m.firstPlayerId = @me THEN m.secondPlayerId ELSE m.firstPlayerId END
    WHERE (m.firstPlayerId = @me OR m.secondPlayerId = @me)
      AND (@cursor IS NULL OR m.endedAt < @until OR (m.endedAt = @until AND m.id < @cursor))
    ORDER BY m.endedAt DESC, m.id DESC`, userId, before ?? '')
  return historyPageSchema.parse({ items: rows.slice(0, 10), next: rows.length > 10 ? rows[9]!.id : null })
}

export async function matchRecord(db: Database, userId: string, id: string) {
  const [row] = await db.query<{ record: string }>(
    'SELECT record FROM dbo.matches WHERE id=? AND (firstPlayerId=? OR secondPlayerId=?)', id, userId, userId)
  return row ? gameRecordSchema.parse(JSON.parse(row.record) as unknown) : null
}

export async function playerStats(db: Database, id: string, { mode, period }: StatsQuery) {
  const [summary] = await db.query<PlayerStats>(`
    DECLARE @me uniqueidentifier = ?, @mode varchar(10) = ?, @period varchar(3) = ?;
    WITH results AS (
      SELECT id, endedAt, CASE WHEN winnerId = @me THEN 'W' WHEN winnerId IS NULL THEN 'D' ELSE 'L' END AS outcome,
        CASE WHEN firstPlayerId = @me THEN firstEloDelta ELSE secondEloDelta END AS delta
      FROM dbo.matches
      WHERE (firstPlayerId = @me OR secondPlayerId = @me) AND endReason <> 'abandoned'
        AND (@mode = 'all' OR mode = @mode) AND (@period = 'all' OR endedAt >= DATEADD(day, -30, SYSUTCDATETIME()))
    ), numbered AS (
      SELECT *, SUM(CASE WHEN outcome = 'W' THEN 0 ELSE 1 END)
        OVER (ORDER BY endedAt DESC, id DESC ROWS UNBOUNDED PRECEDING) AS series
      FROM results
    )
    SELECT COUNT(CASE WHEN outcome='W' THEN 1 END) AS wins,
      COUNT(CASE WHEN outcome='L' THEN 1 END) AS losses, COUNT(CASE WHEN outcome='D' THEN 1 END) AS draws,
      COALESCE(SUM(delta),0) AS delta, COUNT(CASE WHEN series=0 THEN 1 END) AS streak,
      COALESCE((SELECT TOP (1) COUNT(*) FROM numbered WHERE outcome='W' GROUP BY series ORDER BY COUNT(*) DESC),0) AS best,
      COALESCE((SELECT TOP (10) outcome AS [text()] FROM results ORDER BY endedAt DESC,id DESC FOR XML PATH('')),'') AS recent
    FROM numbered`, id, mode, period)
  return playerStatsSchema.parse(summary)
}

export function historyRoutes(app: FastifyInstance, db: Database | undefined) {
  app.get('/api/caro/stats', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    const session = await accountSession(db, sessionHash(request.headers))
    if (!session || !db) return reply.code(401).send({ error: 'session-required' })
    const query = statsQuerySchema.safeParse(request.query)
    if (!query.success) return reply.code(400).send({ error: 'invalid-input' })
    return playerStats(db, session.user.id, query.data)
  })
  app.get('/api/caro/matches', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    const session = await accountSession(db, sessionHash(request.headers))
    if (!session || !db) return reply.code(401).send({ error: 'session-required' })
    const query = historyQuerySchema.safeParse(request.query)
    if (!query.success) return reply.code(400).send({ error: 'invalid-input' })
    return matchPage(db, session.user.id, query.data.before)
  })
  app.get('/api/caro/matches/:id', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    const session = await accountSession(db, sessionHash(request.headers))
    if (!session || !db) return reply.code(401).send({ error: 'session-required' })
    const params = matchIdSchema.safeParse(request.params)
    if (!params.success) return reply.code(400).send({ error: 'invalid-input' })
    const record = await matchRecord(db, session.user.id, params.data.id)
    return record ?? reply.code(404).send({ error: 'match-missing' })
  })
}
