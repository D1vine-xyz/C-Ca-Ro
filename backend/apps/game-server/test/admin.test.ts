import { randomBytes, randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { adminReportSchema } from '@caro/shared-types/online'
import { openRepository } from '../src/repository.js'
import { openQueue } from '../src/queue.js'
import { gameServer } from '../src/app.js'

const url = process.env.CARO_AUTH_TEST_DATABASE_URL
it.skipIf(!url)('checks admin roles on every call and audits session revocation', async () => {
  const repo = await openRepository(url)
  const app = await gameServer({ repository: repo, queue: await openQueue(undefined) })
  const db = repo.database!
  const emails: string[] = []
  async function register() {
    const email = randomUUID() + '@example.test'
    emails.push(email)
    const username = 'Tester ' + randomBytes(8).toString('hex').replace(/\d/g, d => 'abcdefghij'.charAt(Number(d)))
    const response = await app.inject({ method: 'POST', url: '/api/caro/auth/register',
      payload: { username, email, password: randomBytes(14).toString('hex') } })
    expect(response.statusCode).toBe(201)
    const headers = { cookie: String(response.headers['set-cookie']).split(';')[0]! }
    return { username, email,
      report: (q = '') => app.inject({ url: '/api/caro/admin?q=' + encodeURIComponent(q), headers }),
      access: () => app.inject({ url: '/api/caro/admin/access', headers }),
      revoke: (id: string) => app.inject({ method: 'POST', url: '/api/caro/admin/revoke', headers, payload: { id } }),
    }
  }
  try {
    const owner = await register()
    const player = await register()
    expect((await app.inject('/api/caro/admin')).statusCode).toBe(401)
    expect((await owner.access()).json()).toEqual({ allowed: false })
    expect((await owner.report()).statusCode).toBe(403)
    await db.query('UPDATE dbo.users SET isAdmin=1 WHERE email=?', owner.email)
    expect((await owner.access()).json()).toEqual({ allowed: true })
    const report = adminReportSchema.parse((await owner.report(player.username)).json())
    expect(report.rows).toMatchObject([{ username: player.username, sessions: 1, admin: false }])
    const id = report.rows[0]!.id
    const self = adminReportSchema.parse((await owner.report(owner.username)).json()).rows[0]!.id
    expect((await owner.revoke(self)).statusCode).toBe(403)
    expect((await player.revoke(id)).statusCode).toBe(403)
    expect((await owner.revoke(id)).json()).toEqual({ revoked: 1 })
    expect((await player.report()).statusCode).toBe(401)
    expect(await db.query('SELECT affectedSessions FROM dbo.admin_actions WHERE actorId=? AND targetId=?', self, id))
      .toEqual([{ affectedSessions: 1 }])
    await db.query('UPDATE dbo.users SET isAdmin=0 WHERE email=?', owner.email)
    expect((await owner.report()).statusCode).toBe(403)
    expect((await owner.revoke(id)).statusCode).toBe(403)
  } finally {
    for (const email of emails) {
      await db.query('DELETE a FROM dbo.admin_actions a JOIN dbo.users u ON u.id=a.actorId WHERE u.email=?', email)
      await db.query('DELETE FROM dbo.users WHERE email=?', email)
    }
    await app.close()
  }
}, 15_000)
