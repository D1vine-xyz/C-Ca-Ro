import type { FastifyInstance } from 'fastify'
import { friendCommandSchema, socialSchema } from '@caro/shared-types/online'
import type { Friend, FriendCommand } from '@caro/shared-types/online'
import { accountSession, sessionHash } from './accounts.js'
import type { Database } from './database.js'
import type { Lobby } from './lobby.js'

type SocialRow = Omit<Friend, 'presence'> & { peer: string }
type Change = { peer: string } | { error: 'not-found' | 'duplicate' | 'self' | 'limit' }

async function updateFriend(db: Database, me: string, command: FriendCommand): Promise<Change> {
  if (command.type === 'request') {
    return db.transaction<Change>(async query => {
      const [other] = await query<{peer: string}>(
        'SELECT LOWER(CONVERT(char(36), id)) AS peer FROM dbo.users WHERE username=? AND isGuest=0', command.username)
      if (!other) return { error: 'not-found' }
      if (other.peer === me) return { error: 'self' }
      // SQL Server orders uniqueidentifier differently from lexicographic JS strings.
      const [pair] = await query<{a: string; b: string}>(`DECLARE @x uniqueidentifier=?, @y uniqueidentifier=?
        SELECT CASE WHEN @x < @y THEN @x ELSE @y END AS a, CASE WHEN @x < @y THEN @y ELSE @x END AS b`, me, other.peer)
      const { a, b } = pair!
      const existing = await query('SELECT id FROM dbo.friendships WITH (UPDLOCK,HOLDLOCK) WHERE userA=? AND userB=?', a, b)
      if (existing.length) return { error: 'duplicate' }
      const [pending] = await query<{total: number}>(
        'SELECT COUNT(*) AS total FROM dbo.friendships WHERE requester=? AND acceptedAt IS NULL', me)
      if (pending!.total >= 50) return { error: 'limit' }
      await query('INSERT INTO dbo.friendships (userA,userB,requester) VALUES (?,?,?)', a, b, me)
      return other
    })
  }
  const accept = command.type === 'accept'
  const state = accept ? 'received' : command.state
  const [actor] = await db.query<{peer: string}>(`
    DECLARE @me uniqueidentifier = ?
    ${accept ? 'UPDATE dbo.friendships SET acceptedAt=SYSUTCDATETIME()' : 'DELETE FROM dbo.friendships'}
    OUTPUT LOWER(CONVERT(char(36),CASE WHEN deleted.userA=@me THEN deleted.userB ELSE deleted.userA END)) AS peer
    WHERE id=? AND @me IN (userA,userB) AND ${state === 'friend' ? 'acceptedAt IS NOT NULL'
      : state === 'sent' ? 'acceptedAt IS NULL AND requester=@me' : 'acceptedAt IS NULL AND requester<>@me'}`, me, command.id)
  return actor ?? { error: 'not-found' }
}

export function friendRoutes(app: FastifyInstance, db: Database | undefined, lobby: Lobby, notify: (id: string) => void) {
  app.get('/api/caro/friends', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    const session = await accountSession(db, sessionHash(request.headers))
    if (!db || !session) return reply.code(401).send({ error: 'session-required' })
    const rows = await db.query<SocialRow>(`DECLARE @me uniqueidentifier = ?
      SELECT LOWER(CONVERT(char(36),f.id)) AS id, LOWER(CONVERT(char(36),u.id)) AS peer, u.username, u.eloRating,
        CASE WHEN f.acceptedAt IS NOT NULL THEN 'friend' WHEN f.requester=@me THEN 'sent' ELSE 'received' END AS state
      FROM dbo.friendships f JOIN dbo.users u ON u.id=CASE WHEN f.userA=@me THEN f.userB ELSE f.userA END
      WHERE @me IN (f.userA,f.userB) ORDER BY f.requestedAt DESC`, session.user.id)
    const entries = rows.map(({ peer, ...item }) => ({
      ...item, presence: item.state === 'friend' ? lobby.presence(peer) : null,
    }))
    return socialSchema.parse({ entries })
  })

  app.post('/api/caro/friends', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    const session = await accountSession(db, sessionHash(request.headers))
    if (!db || !session) return reply.code(401).send({ error: 'session-required' })
    const command = friendCommandSchema.safeParse(request.body)
    if (!command.success) return reply.code(400).send({ error: 'invalid-input' })
    const result = await updateFriend(db, session.user.id, command.data)
    if ('error' in result) return reply.code(409).send(result)
    notify(result.peer)
    notify(session.user.id)
    return { ok: true }
  })
}
