import { randomBytes, randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { Timeline } from '@caro/game-core'
import { inspectTurnPosition, winningPoints } from '@caro/ai-engine/turn-tables'
import { dailyResultSchema } from '@caro/shared-types'
import { dailyPuzzle } from '../src/daily.js'
import { gameServer } from '../src/app.js'
import { openQueue } from '../src/queue.js'
import { openRepository } from '../src/repository.js'

it('rolls over exactly at midnight Vietnam time', () => {
  const now = Date.parse('2026-01-01T17:00:00Z')
  expect(dailyPuzzle(now - 1, 1)).toMatchObject({ day: '2026-01-01', refreshMs: 1 })
  expect(dailyPuzzle(now, 1)).toMatchObject({ day: '2026-01-02', refreshMs: 86_400_000 })
})

it('checks the curated answer keys against all legal moves including alternative blocks', () => {
  for (let day = 0; day < 6; day++) for (const level of [1, 2, 3] as const) {
    const { record, answers, goal } = dailyPuzzle(Date.UTC(2026, 6, day + 1), level)
    const game = Timeline.fromRecord(record)
    expect(game.state.turn?.stone).toBe(1)
    const keys = (points: { row: number; col: number }[]) => points.map(p => p.row * 15 + p.col).sort()
    if (goal === 'win') expect(keys(winningPoints(game.state, 1))).toEqual(answers.sort())
    else if (goal === 'fork') {
      const moves = []
      for (let row = 0; row < 15; row++) for (let col = 0; col < 15; col++) {
        if (!game.dispatch({ type: 'place', row, col, actor: 'first', at: 50 }).ok) continue
        if (winningPoints(game.state, 1).length >= 2) moves.push({ row, col })
        game.undo()
      }
      expect(keys(moves)).toEqual(answers.sort())
    } else {
      const puzzle = inspectTurnPosition(record)!
      expect(puzzle.goal).toBe(goal === 'block' ? 'block' : 'fork')
      expect(keys(puzzle.solutions)).toEqual(answers.sort())
    }
  }
}, 15_000)

const url = process.env.CARO_AUTH_TEST_DATABASE_URL
it.skipIf(!url)('authenticates, hides answers and scores concurrent submissions exactly once', async () => {
  const repository = await openRepository(url)
  const app = await gameServer({ repository, queue: await openQueue(undefined) })
  const email = randomUUID() + '@example.test'
  try {
    const path = '/api/caro/daily'
    const start = { type: 'start', level: 1 }
    expect((await app.inject({ method: 'POST', url: path, payload: start })).statusCode).toBe(401)
    const username = 'Daily ' + randomBytes(8).toString('hex').replace(/\d/g, d => 'abcdefghij'.charAt(Number(d)))
    const response = await app.inject({ method: 'POST', url: '/api/caro/auth/register',
      payload: { username, email, password: randomBytes(16).toString('hex') } })
    expect(response.statusCode).toBe(201)
    const headers = { cookie: String(response.headers['set-cookie']).split(';')[0]! }
    const send = (payload: object) => app.inject({ method: 'POST', url: path, headers, payload })
    const { day, answers } = dailyPuzzle(Date.now(), 1)
    const pick = { type: 'pick', day, level: 1, cell: 0, expected: 0 }
    expect((await send(pick)).statusCode).toBe(409)
    const result = dailyResultSchema.parse((await send(start)).json())
    expect(result).not.toHaveProperty('answers')
    expect((await send({ ...pick, score: 1000 })).statusCode).toBe(400)
    expect((await send({ ...pick, day: '2020-01-01' })).statusCode).toBe(409)
    await Promise.all([send(pick), send(pick)])
    expect((await send(start)).json()).toMatchObject({ attempts: 1, solved: false })
    const win = { ...pick, cell: answers[0], expected: 1 }
    await Promise.all([send(win), send(win)])
    const saved = dailyResultSchema.parse((await send(start)).json())
    expect(saved).toMatchObject({ attempts: 2, score: 500, solved: true })
    expect(saved.history).toHaveLength(1)
    expect(saved.history[0]).toMatchObject({ day, score: 500, elapsedMs: saved.elapsedMs })
  } finally {
    await repository.database!.query('DELETE FROM dbo.users WHERE email=?', email)
    await app.close()
  }
}, 15_000)
