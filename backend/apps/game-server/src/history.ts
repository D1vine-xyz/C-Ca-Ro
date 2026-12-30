import type { FastifyInstance } from 'fastify'
import { matchSummarySchema, type MatchSummary } from '@caro/shared-types/online'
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
  type Lists = 'rules' | 'sides' | 'trend' | 'rivals'
  const [summary] = await db.query<Omit<PlayerStats, Lists> & Record<Lists, string>>(`
    SET NOCOUNT ON;
    DECLARE @me uniqueidentifier = ?, @mode varchar(10) = ?, @days int = ?;
    DECLARE @elo int = (SELECT eloRating FROM dbo.users WHERE id=@me);
    -- Materialize once. Only Swap2 needs the color choice from the record.
    SELECT m.id, m.endedAt, m.mode, m.ruleSet,
      CASE WHEN firstPlayerId=@me THEN secondPlayerId ELSE firstPlayerId END AS opponent,
      CASE WHEN winnerId=@me THEN 'W' WHEN winnerId IS NULL THEN 'D' ELSE 'L' END AS outcome,
      CASE WHEN firstPlayerId=@me THEN firstEloDelta ELSE secondEloDelta END AS delta,
      CASE WHEN startedAt <= endedAt AND YEAR(startedAt)>1970 THEN DATEDIFF_BIG(second,startedAt,endedAt) ELSE 0 END AS seconds,
      CASE WHEN m.ruleSet='swap2' THEN
        CASE WHEN c.actor=(CASE WHEN firstPlayerId=@me THEN 'first' ELSE 'second' END) THEN c.stone ELSE 3-c.stone END
        ELSE CASE WHEN firstPlayerId=@me THEN 1 ELSE 2 END END AS stone
    INTO #games FROM dbo.matches AS m
    OUTER APPLY (SELECT TOP(1) actor,stone FROM OPENJSON(CASE WHEN m.ruleSet='swap2' THEN m.record ELSE N'{}' END,'$.commands')
      WITH (actor varchar(8), stone int, [type] varchar(20)) WHERE [type]='choose-color') c
    WHERE (firstPlayerId=@me OR secondPlayerId=@me) AND endReason<>'abandoned'
      AND (@mode='all' OR mode=@mode) AND (@days=0 OR endedAt>=DATEADD(day,-@days,SYSUTCDATETIME()));
    WITH numbered AS (
      SELECT *, SUM(CASE WHEN outcome='W' THEN 0 ELSE 1 END)
        OVER (ORDER BY endedAt DESC,id DESC ROWS UNBOUNDED PRECEDING) AS series,
        SUM(delta) OVER (ORDER BY endedAt DESC,id DESC ROWS UNBOUNDED PRECEDING) AS change
      FROM #games
    )
    SELECT COUNT(CASE WHEN outcome='W' THEN 1 END) AS wins,
      COUNT(CASE WHEN outcome='L' THEN 1 END) AS losses, COUNT(CASE WHEN outcome='D' THEN 1 END) AS draws,
      COALESCE(SUM(delta),0) AS delta, COUNT(CASE WHEN series=0 THEN 1 END) AS streak,
      COALESCE((SELECT TOP (1) COUNT(*) FROM numbered WHERE outcome='W' GROUP BY series ORDER BY COUNT(*) DESC),0) AS best,
      COALESCE((SELECT TOP (10) outcome AS [text()] FROM #games ORDER BY endedAt DESC,id DESC FOR XML PATH('')),'') AS recent,
      CONVERT(float,COALESCE(SUM(seconds),0)) AS seconds,
      @elo - COALESCE(MIN(CASE WHEN change<0 THEN change END),0) AS peak,
      (SELECT TOP(50) CONVERT(varchar(23),endedAt,126)+'Z' AS [at], @elo-change+delta AS rating, delta
        FROM numbered WHERE mode='ranked' ORDER BY endedAt DESC,id DESC FOR JSON PATH) AS trend,
      (SELECT ruleSet AS [rule], COUNT(*) AS total, COUNT(CASE WHEN outcome='W' THEN 1 END) AS wins
        FROM #games GROUP BY ruleSet ORDER BY ruleSet FOR JSON PATH) AS rules,
      (SELECT stone, COUNT(*) AS total, COUNT(CASE WHEN outcome='W' THEN 1 END) AS wins
        FROM #games WHERE stone IS NOT NULL GROUP BY stone ORDER BY stone FOR JSON PATH) AS sides,
      (SELECT TOP(20) u.username, COUNT(*) AS total, COUNT(CASE WHEN outcome='W' THEN 1 END) AS wins,
        COUNT(CASE WHEN outcome='D' THEN 1 END) AS draws FROM #games g JOIN dbo.users u ON u.id=g.opponent
        GROUP BY u.id,u.username ORDER BY MAX(g.endedAt) DESC,u.id FOR JSON PATH) AS rivals
    FROM numbered`, id, mode, period === 'all' ? 0 : Number(period))
  if (!summary) throw new Error('Missing match statistics')
  // SQL Server can return NULL for a JSON subquery over an empty selection.
  return playerStatsSchema.parse({ ...summary, trend: JSON.parse(summary.trend ?? '[]') as unknown,
    rules: JSON.parse(summary.rules ?? '[]') as unknown, sides: JSON.parse(summary.sides ?? '[]') as unknown,
    rivals: JSON.parse(summary.rivals ?? '[]') as unknown })
}

export async function matchSummary(db: Database, userId: string, id: string) {
  const [row] = await db.query<MatchSummary>(`
    DECLARE @me uniqueidentifier = ?
    SELECT a.avatar AS firstAvatar, b.avatar AS secondAvatar,
      CASE WHEN m.firstPlayerId=@me THEN m.firstEloDelta ELSE m.secondEloDelta END AS delta,
      CASE WHEN m.firstPlayerId=@me THEN a.eloRating ELSE b.eloRating END -
        COALESCE((SELECT SUM(CASE WHEN n.firstPlayerId=@me THEN n.firstEloDelta ELSE n.secondEloDelta END)
          FROM dbo.matches n WHERE (n.firstPlayerId=@me OR n.secondPlayerId=@me)
            AND (n.endedAt>m.endedAt OR (n.endedAt=m.endedAt AND n.id>m.id))),0) AS [after]
    FROM dbo.matches m JOIN dbo.users a ON a.id=m.firstPlayerId JOIN dbo.users b ON b.id=m.secondPlayerId
    WHERE m.id=? AND (m.firstPlayerId=@me OR m.secondPlayerId=@me)`, userId, id)
  return row ? matchSummarySchema.parse(row) : null
}

export function historyRoutes(app: FastifyInstance, db: Database | undefined) {
  app.get('/api/caro/matches/:id/summary', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    const session = await accountSession(db, sessionHash(request.headers))
    if (!session || !db) return reply.code(401).send({ error: 'session-required' })
    const params = matchIdSchema.safeParse(request.params)
    if (!params.success) return reply.code(400).send({ error: 'invalid-input' })
    const summary = await matchSummary(db, session.user.id, params.data.id)
    return summary ?? reply.code(404).send({ error: 'match-missing' })
  })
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
