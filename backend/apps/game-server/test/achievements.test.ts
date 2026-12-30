import { randomBytes, randomUUID } from 'node:crypto'
import { it, expect } from 'vitest'
import { Timeline } from '@caro/game-core'
import { achievementSchema } from '@caro/shared-types'
import { openRepository } from '../src/repository.js'
import { openQueue } from '../src/queue.js'
import { gameServer } from '../src/app.js'

const url = process.env.CARO_AUTH_TEST_DATABASE_URL
it.skipIf(!url)('derives progress from completed games and allows only earned frames and titles', async () => {
  const repo = await openRepository(url)
  const db = repo.database!
  const app = await gameServer({ repository: repo, queue: await openQueue(undefined) })
  const path = '/api/caro/achievements'
  const emails: string[] = []
  async function register() {
    const email = randomUUID() + '@example.test'
    emails.push(email)
    const username = 'Award ' + randomBytes(8).toString('hex').replace(/\d/g, d => 'abcdefghij'.charAt(Number(d)))
    const response = await app.inject({ method: 'POST', url: '/api/caro/auth/register',
      payload: { username, email, password: randomBytes(14).toString('hex') } })
    expect(response.statusCode).toBe(201)
    const headers = { cookie: String(response.headers['set-cookie']).split(';')[0]! }
    const [row] = await db.query<{ id: string }>('SELECT LOWER(CONVERT(char(36),id)) AS id FROM dbo.users WHERE email=?', email)
    return {
      id: row!.id,
      send: (payload: object) => app.inject({ method: 'PATCH', url: path, payload, headers }),
      read: async () => achievementSchema.parse((await app.inject({ url: path, headers })).json()),
    }
  }
  const matches: string[] = []
  try {
    expect((await app.inject(path)).statusCode).toBe(401)
    const a = await register()
    const b = await register()
    expect((await a.send({ title: 'streak', frame: null, count: 5 })).statusCode).toBe(400)
    expect((await a.send({ title: 'streak', frame: null })).statusCode).toBe(403)
    for (let i = 0; i < 7; i++) {
      const id = randomUUID()
      matches.push(id)
      await repo.finish({ id, mode: 'ranked', code: 'ABC234', first: a.id, second: b.id, record: new Timeline().record(),
        endedAt: Date.UTC(2026, 1, 1 + i), result: { winner: i === 6 ? 'second' : 'first', reason: 'resign' } })
    }
    const [profile] = await Promise.all([a.read(), a.read()])
    expect(profile.awards.filter(item => item.unlocked).map(item => item.id)).toEqual(['first', 'streak', 'days'])
    expect(profile.awards.find(item => item.id === 'streak')?.count).toBe(6)
    expect((await a.send({ title: 'first', frame: 'streak' })).statusCode).toBe(200)
    expect(await a.read()).toMatchObject({ title: 'first', frame: 'streak' })
    expect(await b.read()).toMatchObject({ title: null, frame: null })
    expect((await a.send({ title: null, frame: null })).statusCode).toBe(200)
    expect(await a.read()).toMatchObject({ title: null, frame: null })
  } finally {
    for (const id of matches) await db.query('DELETE dbo.matches WHERE id=?', id)
    for (const email of emails) await db.query('DELETE dbo.users WHERE email=?', email)
    await app.close()
  }
}, 20_000)
