import type { FastifyInstance, FastifyRequest } from 'fastify'
import { adminQuerySchema, adminReportSchema, adminTargetSchema } from '@caro/shared-types/online'
import type { AdminReport } from '@caro/shared-types/online'
import { sessionHash } from './accounts.js'
import type { Database } from './database.js'
import type { Lobby } from './lobby.js'

const pageSize = 10
export function adminRoutes(app: FastifyInstance, db: Database | undefined, lobby: Lobby, revoke: (hash: string) => void) {
  async function access(request: FastifyRequest) {
    const hash = sessionHash(request.headers)
    if (!hash || !db) return
    const [actor] = await db.query<{id: string; allowed: boolean}>(`
      SELECT LOWER(CONVERT(char(36), u.id)) AS id, u.isAdmin AS allowed
      FROM dbo.account_sessions s JOIN dbo.users u ON u.id=s.userId
      WHERE s.tokenHash=? AND s.expiresAt>SYSUTCDATETIME() AND u.isGuest=0`, hash)
    return actor
  }

  app.get('/api/caro/admin/access', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    const actor = await access(request)
    return { allowed: actor?.allowed === true }
  })

  app.get('/api/caro/admin', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    const actor = await access(request)
    if (!db || !actor) return reply.code(401).send({ error: 'session-required' })
    if (!actor.allowed) return reply.code(403).send({ error: 'admin-only' })
    const query = adminQuerySchema.safeParse(request.query)
    if (!query.success) return reply.code(400).send({ error: 'invalid-input' })
    const { page, q } = query.data
    const [totals] = await db.query<{users: number; games: number}>(`SELECT
      (SELECT COUNT(*) FROM dbo.users WHERE isGuest=0) AS users,
      (SELECT COUNT(*) FROM dbo.matches) AS games`)
    const rows = await db.query<AdminReport['rows'][number]>(`
      DECLARE @term nvarchar(32)=?, @skip int=?
      SELECT LOWER(CONVERT(char(36),u.id)) AS id, u.username, u.eloRating, u.isAdmin AS admin,
        (SELECT COUNT(*) FROM dbo.account_sessions s WHERE s.userId=u.id AND s.expiresAt>SYSUTCDATETIME()) AS sessions
      FROM dbo.users u WHERE u.isGuest=0 AND (@term=N'' OR CHARINDEX(@term,u.username)>0)
      ORDER BY u.username OFFSET @skip ROWS FETCH NEXT ${pageSize + 1} ROWS ONLY`, q, (page - 1) * pageSize)
    return adminReportSchema.parse({ ...totals, live: lobby.stats(), hasNext: rows.length > pageSize, rows: rows.slice(0, pageSize) })
  })

  app.post('/api/caro/admin/revoke', { config: { rateLimit: { max: 12, timeWindow: '1 minute' } } }, async (request, reply) => {
    const actor = await access(request)
    if (!db || !actor) return reply.code(401).send({ error: 'session-required' })
    if (!actor.allowed) return reply.code(403).send({ error: 'admin-only' })
    const target = adminTargetSchema.safeParse(request.body)
    if (!target.success) return reply.code(400).send({ error: 'invalid-input' })
    const tokens = await db.transaction(async query => {
      // Check both roles again under lock, including the initiating session.
      const [allowed] = await query(`SELECT t.id FROM dbo.users t WITH (UPDLOCK,HOLDLOCK)
        WHERE t.id=? AND t.isAdmin=0 AND t.isGuest=0 AND EXISTS (
          SELECT 1 FROM dbo.users a WITH (HOLDLOCK) JOIN dbo.account_sessions s WITH (HOLDLOCK) ON a.id=s.userId
          WHERE a.id=? AND a.isAdmin=1 AND a.isGuest=0 AND s.tokenHash=? AND s.expiresAt>SYSUTCDATETIME()
        )`, target.data.id, actor.id, sessionHash(request.headers)!)
      if (!allowed) return null
      const removed = await query<{tokenHash: string}>(
        'DELETE FROM dbo.account_sessions OUTPUT deleted.tokenHash WHERE userId=?', target.data.id)
      await query(`INSERT INTO dbo.admin_actions(actorId,targetId,actionName,affectedSessions)
        VALUES (?,?,'revoke_sessions',?)`, actor.id, target.data.id, removed.length)
      return removed
    })
    if (!tokens) return reply.code(403).send({ error: 'target-unavailable' })
    for (const token of tokens) revoke(token.tokenHash)
    return { revoked: tokens.length }
  })
}
