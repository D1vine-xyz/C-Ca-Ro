import { randomBytes, randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { socialSchema } from '@caro/shared-types/online'
import { openRepository } from '../src/repository.js'
import { openQueue } from '../src/queue.js'
import { gameServer } from '../src/app.js'

const url = process.env.CARO_AUTH_TEST_DATABASE_URL
it.skipIf(!url)('persists one friendship per pair and only lets the recipient accept', async () => {
  const repo = await openRepository(url)
  const app = await gameServer({ repository: repo, queue: await openQueue(undefined) })
  const db = repo.database!
  const emails: string[] = []
  async function register() {
    const email = randomUUID() + '@example.test'
    emails.push(email)
    const username = 'Friend ' + randomBytes(8).toString('hex').replace(/\d/g, d => 'abcdefghij'.charAt(Number(d)))
    const response = await app.inject({ method: 'POST', url: '/api/caro/auth/register',
      payload: { username, email, password: randomBytes(14).toString('hex') } })
    expect(response.statusCode).toBe(201)
    const headers = { cookie: String(response.headers['set-cookie']).split(';')[0]! }
    return { username,
      duel: (payload: object) => app.inject({ method: 'POST', url: '/api/caro/friends/duel', headers, payload }),
      send: (payload: object) => app.inject({ method: 'POST', url: '/api/caro/friends', headers, payload }),
      list: async () => socialSchema.parse((await app.inject({ url: '/api/caro/friends', headers })).json()).entries,
    }
  }
  try {
    const a = await register()
    const b = await register()
    const outsider = await register()
    expect((await app.inject('/api/caro/friends')).statusCode).toBe(401)
    const request = { type: 'request', username: b.username }
    expect((await b.send(request)).statusCode).toBe(409)
    expect((await a.send(request)).statusCode).toBe(200)
    expect((await b.send({ type: 'request', username: a.username })).statusCode).toBe(409)
    const [entry] = await b.list()
    expect(entry).toMatchObject({ state: 'received', presence: null, username: a.username })
    const invite = { action: 'invite', id: entry!.id }
    expect((await a.duel(invite)).statusCode).toBe(403)
    const accept = { type: 'accept', id: entry!.id }
    expect((await a.send(accept)).statusCode).toBe(409)
    expect((await outsider.send(accept)).statusCode).toBe(409)
    expect((await b.send(accept)).statusCode).toBe(200)
    expect(await a.list()).toMatchObject([{ username: b.username, state: 'friend', presence: 'offline' }])
    expect((await outsider.duel(invite)).statusCode).toBe(403)
    expect((await a.duel(invite)).statusCode).toBe(409) // offline friend
    expect((await b.duel({ ...invite, action: 'accept', offer: randomUUID() })).statusCode).toBe(409)
    const remove = { type: 'remove', id: entry!.id, state: 'friend' }
    expect((await a.send({ ...remove, state: 'sent' })).statusCode).toBe(409)
    expect((await outsider.send(remove)).statusCode).toBe(409)
    expect((await a.send(remove)).statusCode).toBe(200)
    expect(await b.list()).toEqual([])
  } finally {
    for (const email of emails) {
      await db.query('DELETE f FROM dbo.friendships f JOIN dbo.users u ON u.id IN (f.userA,f.userB) WHERE u.email=?', email)
      await db.query('DELETE FROM dbo.users WHERE email=?', email)
    }
    await app.close()
  }
}, 15_000)
