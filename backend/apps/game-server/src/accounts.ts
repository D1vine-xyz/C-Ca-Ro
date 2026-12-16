import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { Database } from './database.js'
import { recoveryMailer } from './recovery-mail.js'
import { sameOrigin } from './origin.js'
import type { Guest } from '@caro/shared-types/online'
import { resetPasswordSchema, accountAvatarSchema, avatarMaxLength, avatarPrefix, playerNameSchema, tokenSchema } from '@caro/shared-types/online'

const week = 7 * 24 * 60 * 60
const login = z.strictObject({ email: z.email().max(254).transform(s => s.toLowerCase()), password: z.string().min(1).max(128) })
const register = login.extend({
  username: playerNameSchema,
  password: z.string().min(8).max(128), guestToken: tokenSchema.optional(),
})
const renameProfile = z.strictObject({ username: playerNameSchema })
const isUniqueConflict = (error: unknown): boolean =>
  !!error && typeof error === 'object' && 'code' in error && [2601, 2627].includes(Number(error.code))

function isJpegAvatar(avatar: string): boolean {
  const encoded = avatar.slice(avatarPrefix.length)
  const image = Buffer.from(encoded, 'base64')
  return image.length >= 4 && image[0] === 0xff && image[1] === 0xd8
    && image[image.length - 2] === 0xff && image[image.length - 1] === 0xd9
    && image.toString('base64') === encoded
}
const randomToken = () => randomBytes(32).toString('base64url')
export const tokenDigest = (token: string) => createHash('sha256').update(token).digest('hex')
export function sessionHash(headers: FastifyRequest['headers']): string | undefined {
  let token: string | undefined
  if (headers.authorization !== undefined) {
    token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(headers.authorization)?.[1]
  } else if (sameOrigin(headers.origin, headers.host)) {
    token = headers.cookie?.split(';').map(item => item.trim()).find(item => item.startsWith('caro_session='))?.slice(13)
  }
  return token && tokenSchema.safeParse(token).success ? tokenDigest(token) : undefined
}
export async function accountSession(db: Database | undefined, hash: string | undefined) {
  if (!db || !hash) return null

  const rows = await db.query<Guest & {email: string; expiresAt: Date}>(`SELECT LOWER(CONVERT(char(36),u.id)) AS id,
    u.username,u.email,u.wins,u.losses,u.draws,u.eloRating,s.expiresAt FROM dbo.account_sessions s
    JOIN dbo.users u ON u.id=s.userId WHERE s.tokenHash=? AND s.expiresAt>SYSUTCDATETIME()`, hash)
  const row = rows[0]
  if (!row) return null
  const { expiresAt, ...user } = row
  return { expiresAt, user }
}
const derive = promisify(scrypt)
async function passwordKey(password: string, salt: string) {
  return await derive(password, salt, 64) as Buffer
}
function recoveryDigest(code: string): string {
  return tokenDigest('caro-recovery:' + code)
}
async function encodePassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  return salt + ':' + (await passwordKey(password, salt)).toString('hex')
}
async function passwordMatches(password: string, encoded?: string): Promise<boolean> {
  const [salt, hash] = encoded?.split(':') ?? []
  const actual = await passwordKey(password, salt ?? 'caro-missing-account')
  return !!hash && /^[a-f0-9]{128}$/.test(hash) && timingSafeEqual(actual, Buffer.from(hash, 'hex'))
}
function cookie(request: FastifyRequest, reply: FastifyReply, value: string, age: number) {
  const secure = request.protocol === 'https' || process.env.NODE_ENV === 'production'
  reply.header('Set-Cookie', 'caro_session=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + age + (secure ? '; Secure' : ''))
}
function loginResponse(request: FastifyRequest, reply: FastifyReply, token: string, account: { username: string; email: string }) {
  if (request.headers['x-caro-session'] === 'bearer') return { account, sessionToken: token }
  cookie(request, reply, token, week)
  return { account }
}
export function accountRoutes(app: FastifyInstance, db: Database | undefined, revoke: (hash: string) => void) {
  const limited = { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }
  app.addHook('onRequest', async (request, reply) => {
    if (request.url.startsWith('/api/caro/auth/')) {
      reply.header('Cache-Control', 'no-store')
      if ((request.method === 'POST' || request.method === 'PATCH') && request.headers['content-type']?.split(';')[0] !== 'application/json') {
        return reply.code(415).send({ error: 'invalid-input' })
      }
    }
  })
  app.get('/api/caro/auth/session', async request => {
    const session = await accountSession(db, sessionHash(request.headers))
    return { account: session ? { username: session.user.username, email: session.user.email } : null }
  })
  app.get('/api/caro/auth/avatar', async (request, reply) => {
    if (!db) return reply.code(503).send({ error: 'database-offline' })
    const hash = sessionHash(request.headers)
    if (!hash) return reply.code(401).send({ error: 'session-required' })
    const [profile] = await db.query<{ avatar: string | null }>(
      `SELECT u.avatar FROM dbo.users AS u JOIN dbo.account_sessions AS s ON s.userId=u.id
       WHERE s.tokenHash=? AND s.expiresAt>SYSUTCDATETIME()`, hash)
    return profile ?? reply.code(401).send({ error: 'session-required' })
  })
  app.patch('/api/caro/auth/avatar', { ...limited, bodyLimit: avatarMaxLength + 64 }, async (request, reply) => {
    if (!db) return reply.code(503).send({ error: 'database-offline' })
    const hash = sessionHash(request.headers)
    if (!hash) return reply.code(401).send({ error: 'session-required' })
    const parsed = accountAvatarSchema.safeParse(request.body)
    if (!parsed.success || (parsed.data.avatar !== null && !isJpegAvatar(parsed.data.avatar))) {
      return reply.code(400).send({ error: 'invalid-avatar' })
    }
    const [profile] = await db.query<{ avatar: string | null }>(
      `UPDATE u SET avatar=NULLIF(CONVERT(varchar(max), ?), '') OUTPUT inserted.avatar
       FROM dbo.users AS u JOIN dbo.account_sessions AS s ON s.userId=u.id
       WHERE s.tokenHash=? AND s.expiresAt>SYSUTCDATETIME()`, parsed.data.avatar ?? '', hash)
    return profile ?? reply.code(401).send({ error: 'session-required' })
  })
  app.patch('/api/caro/auth/profile', limited, async (request, reply) => {
    if (!db) return reply.code(503).send({ error: 'database-offline' })
    const hash = sessionHash(request.headers)
    if (!hash) return reply.code(401).send({ error: 'session-required' })
    const parsed = renameProfile.safeParse(request.body)
    if (!parsed.success) return reply.code(400).send({ error: 'invalid-input' })
    try {
      const [account] = await db.query<{ username: string; email: string }>(
        `UPDATE u SET username=?
         OUTPUT inserted.username, inserted.email
         FROM dbo.users AS u JOIN dbo.account_sessions AS s ON s.userId=u.id
         WHERE s.tokenHash=? AND s.expiresAt>SYSUTCDATETIME()`, parsed.data.username, hash)
      if (!account) return reply.code(401).send({ error: 'session-required' })
      return { account }
    } catch (error) {
      if (isUniqueConflict(error)) return reply.code(409).send({ error: 'account-conflict', fields: ['username'] })
      throw error
    }
  })
  app.post('/api/caro/auth/register', limited, async (request, reply) => {
    if (!db) return reply.code(503).send({ error: 'database-offline' })
    const parsed = register.safeParse(request.body)
    if (!parsed.success) return reply.code(400).send({ error: 'invalid-input' })
    const { email, username, password, guestToken } = parsed.data
    const passwordHash = await encodePassword(password)

    const token = randomToken()
    try {
      await db.transaction(async query => {
        const guest = guestToken ? (await query<{id:string}>('SELECT id FROM dbo.users WITH (UPDLOCK,HOLDLOCK) WHERE tokenHash=? AND isGuest=1', tokenDigest(guestToken)))[0] : undefined
        const id = guest?.id ?? randomUUID()
        const newHash = tokenDigest(randomToken())
        if (guest) {
          await query('UPDATE dbo.users SET email=?,username=?,passwordHash=?,isGuest=0,tokenHash=? WHERE id=?',
            email, username, passwordHash, newHash, id)
        } else {
          await query('INSERT INTO dbo.users (email,username,passwordHash,isGuest,tokenHash,id) VALUES (?,?,?,0,?,?)',
            email, username, passwordHash, newHash, id)
        }
        await query('INSERT INTO dbo.account_sessions (userId,tokenHash,expiresAt) VALUES (?,?,?)',
          id, tokenDigest(token), new Date(Date.now() + week * 1000))
      })
    } catch (error) {
      if (isUniqueConflict(error)) {
        const [conflict] = await db.query<{ usernameMatch: number; emailMatch: number }>(
          `SELECT
            CASE WHEN EXISTS (SELECT 1 FROM dbo.users WHERE username=?) THEN 1 ELSE 0 END AS usernameMatch,
            CASE WHEN EXISTS (SELECT 1 FROM dbo.users WHERE email=?) THEN 1 ELSE 0 END AS emailMatch`,
          username, email)
        const fields: Array<'username' | 'email'> = []
        if (conflict?.usernameMatch) fields.push('username')
        if (conflict?.emailMatch) fields.push('email')
        return reply.code(409).send({ error: 'account-conflict', fields })
      }
      throw error
    }
    if (guestToken) revoke(tokenDigest(guestToken))
    return reply.code(201).send(loginResponse(request, reply, token, { username, email }))
  })
  app.post('/api/caro/auth/login', limited, async (request, reply) => {
    if (!db) return reply.code(503).send({ error: 'database-offline' })
    const parsed = login.safeParse(request.body)
    if (!parsed.success) return reply.code(400).send({ error: 'invalid-input' })
    const [user] = await db.query<{id: string; email: string; username: string; passwordHash: string}>('SELECT id,email,username,passwordHash FROM dbo.users WHERE email=? AND isGuest=0', parsed.data.email)
    const valid = await passwordMatches(parsed.data.password, user?.passwordHash)
    if (!user || !valid) return reply.code(401).send({ error: 'invalid-login' })
    const token = randomToken()

    const issued = await db.transaction(async query => {
      // An intervening recovery must invalidate even an in-flight login with the previous password.
      const [current] = await query('SELECT id FROM dbo.users WITH (UPDLOCK) WHERE id=? AND passwordHash=?', user.id, user.passwordHash)
      if (!current) return false
      await query('DELETE FROM dbo.account_sessions WHERE userId=? AND expiresAt<=SYSUTCDATETIME()', user.id)
      await query('INSERT INTO dbo.account_sessions (userId,tokenHash,expiresAt) VALUES (?,?,?)',
        user.id, tokenDigest(token), new Date(Date.now() + week * 1000))
      return true
    })
    if (!issued) return reply.code(401).send({ error: 'invalid-login' })
    return loginResponse(request, reply, token, { username: user.username, email: user.email })
  })
  const recoveryLimit = { config: { rateLimit: { max: 8, timeWindow: '1 minute' } } }
  app.post('/api/caro/auth/recovery-code', recoveryLimit, async (request, reply) => {
    if (!db) return reply.code(503).send({ error: 'database-offline' })
    const hash = sessionHash(request.headers)
    const parsed = z.strictObject({ password: z.string().min(1).max(128) }).safeParse(request.body)
    if (!parsed.success) return reply.code(400).send({ error: 'invalid-input' })
    const session = await accountSession(db, hash)
    if (!session || !hash) return reply.code(401).send({ error: 'session-required' })
    const id = session.user.id
    const [user] = await db.query<{ passwordHash: string }>('SELECT passwordHash FROM dbo.users WHERE id=?', id)
    if (!await passwordMatches(parsed.data.password, user?.passwordHash)) {
      return reply.code(401).send({ error: 'invalid-login' })
    }
    const code = randomBytes(16).toString('hex').toUpperCase()
    const issued = await db.transaction(async query => {
      const [current] = await query(`SELECT u.id FROM dbo.users u WITH (UPDLOCK)
        JOIN dbo.account_sessions s ON s.userId=u.id
        WHERE u.id=? AND s.tokenHash=? AND s.expiresAt>SYSUTCDATETIME()`, id, hash)
      if (!current) return false
      await query("DELETE FROM dbo.account_recovery WHERE userId=? AND purpose='backup'", id)
      await query("INSERT INTO dbo.account_recovery(userId,purpose,codeHash) VALUES (?,'backup',?)", id, recoveryDigest(code))
      return true
    })
    if (!issued) return reply.code(401).send({ error: 'session-required' })
    return { code }
  })
  app.post('/api/caro/auth/forgot-password', recoveryLimit, async (request, reply) => {
    const mail = recoveryMailer()
    if (!db || !mail) return reply.code(503).send({ error: 'mail-offline' })
    const input = z.strictObject({ email: z.email().max(254).toLowerCase() }).safeParse(request.body)
    if (!input.success) return reply.code(400).send({ error: 'invalid-input' })
    // Keep the public response independent of account existence and delivery time.
    const code = randomBytes(16).toString('hex').toUpperCase()
    const digest = recoveryDigest(code)
    void db.transaction(async query => {
      const [user] = await query<{id: string; email: string}>(`SELECT id,email FROM dbo.users WITH (UPDLOCK)
        WHERE email=? AND isGuest=0`, input.data.email)
      if (!user) return null
      const [recent] = await query(`SELECT userId FROM dbo.account_recovery
        WHERE userId=? AND purpose='email' AND issuedAt>DATEADD(minute,-1,SYSUTCDATETIME())`, user.id)
      if (recent) return null
      await query("DELETE FROM dbo.account_recovery WHERE userId=? AND purpose='email'", user.id)
      await query(`INSERT INTO dbo.account_recovery(userId,purpose,codeHash,expiresAt)
        VALUES (?,'email',?,DATEADD(minute,15,SYSUTCDATETIME()))`, user.id, digest)
      return user.email
    }).then(async address => {
      if (address) await mail(address, code)
    }).catch(() => app.log.error('Could not issue or deliver a recovery email'))
    return reply.code(202).send({ ok: true })
  })
  app.post('/api/caro/auth/reset-password', recoveryLimit, async (request, reply) => {
    if (!db) return reply.code(503).send({ error: 'database-offline' })
    const parsed = resetPasswordSchema.safeParse(request.body)
    if (!parsed.success) return reply.code(400).send({ error: 'invalid-recovery' })
    const { email, password, code } = parsed.data
    const passwordHash = await encodePassword(password)
    const revoked = await db.transaction(async query => {
      const [user] = await query<{ id: string }>('SELECT id FROM dbo.users WITH (UPDLOCK) WHERE email=? AND isGuest=0', email)
      if (!user) return null
      const [grant] = await query(`SELECT userId FROM dbo.account_recovery WHERE userId=? AND codeHash=?
        AND (expiresAt IS NULL OR expiresAt>SYSUTCDATETIME())`, user.id, recoveryDigest(code))
      if (!grant) return null
      await query('UPDATE dbo.users SET passwordHash=? WHERE id=?', passwordHash, user.id)
      await query('DELETE FROM dbo.account_recovery WHERE userId=?', user.id)
      return query<{ tokenHash: string }>('DELETE FROM dbo.account_sessions OUTPUT deleted.tokenHash WHERE userId=?', user.id)
    })
    if (!revoked) return reply.code(400).send({ error: 'invalid-recovery' })
    for (const row of revoked) revoke(row.tokenHash)
    return { ok: true }
  })
  app.post('/api/caro/auth/logout', async (request, reply) => {
    const hash = sessionHash(request.headers)
    if (hash && db) { await db.query('DELETE FROM dbo.account_sessions WHERE tokenHash=?', hash); revoke(hash) }
    if (!request.headers.authorization && sameOrigin(request.headers.origin, request.headers.host)) cookie(request, reply, '', 0)
    return { account: null }
  })
}
