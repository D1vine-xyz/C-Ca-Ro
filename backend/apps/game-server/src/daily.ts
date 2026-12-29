import type { FastifyInstance } from 'fastify'
import type { z } from 'zod'
import { Timeline } from '@caro/game-core'
import { dailyInputSchema, dailyResultSchema } from '@caro/shared-types'
import { accountSession, sessionHash } from './accounts.js'
import type { Database } from './database.js'

type Input = z.infer<typeof dailyInputSchema>
type Level = Input['level']
type Result = z.infer<typeof dailyResultSchema>
type Progress = { attempts: number; elapsedMs: number; lastCell: number | null; solved: number }

// The tests check all blank cells against the engine, including alternative blocks
// allowed by the Vietnamese blocked-ends rule. Keep these answers server-side.
const lessons = {
  1: [
    ['win', 'F8 G8 I8 J8 G10', 'F7 G7 J7 H9 K8', 'H8'],
    ['win', 'G7 H8 J10 K11 H10', 'F7 G8 H9 I8 I10', 'I9'],
    ['win', 'H8 G9 G8 G6 I7 J6 F7', 'H9 I9 I8 G7 F10 J7 L10', 'K5'],
  ],
  2: [
    ['block', 'G7 H9 K8 J7 J9', 'F8 G8 I8 J8 H10', 'H8 E8'],
    ['block', 'G8 H7 K8 J7 J9 H10', 'F6 G7 I9 J10 F8 I7', 'H8'],
    ['block', 'H9 I9 I8 G7 F10 J7 L10', 'H8 G9 G8 G6 I7 J6 F7', 'K5 L4'],
  ],
  3: [
    ['fork', 'E7 F8 G9 G7 I7 J7', 'G8 H9 G6 I6 E8 K10', 'D6 H10'],
    ['defuse', 'G7 H7 I9 J9', 'G8 H8 I8 H10', 'J8 F8 E8 K8'],
    ['fork', 'E8 G8 I8 H6 H7 H9', 'G7 F8 G10 J9 I7 J6', 'H8'],
    ['defuse', 'G8 H9 G6 I6 E8 K10', 'E7 F8 G9 G7 I7 J7', 'H10 D6 C5 I11'],
    ['fork', 'G7 H7 I9 J9 H9', 'F6 G8 I8 I7 H10', 'G9 K9'],
    ['defuse', 'G7 F8 G10 J9 I7 J6', 'E8 G8 I8 H6 H7 H9', 'H8 H4 H5 H10 H11'],
  ],
} as const

const dayMs = 86_400_000
export function dailyPuzzle(now: number, level: Level) {
  const local = now + 7 * 3_600_000
  const day = new Date(local).toISOString().slice(0, 10)
  const index = Math.floor(local / dayMs)
  const pool = lessons[level]
  const [goal, black, white, answers] = pool[index % pool.length]!
  // Apply the same reflection, rotation and translation to the entire lesson.
  const variant = (Math.floor(index / pool.length) * 37 + level * 13) % 72
  function transform(s: string) {
    let row = Number(s.slice(1)) - 8
    let col = s.charCodeAt(0) - 72
    if (variant & 1) row *= -1
    if (variant & 2) col *= -1
    if (variant & 4) [row, col] = [col, row]
    return (row + 6 + Math.floor(variant / 8) % 3) * 15 + col + 6 + Math.floor(variant / 24)
  }
  const timeline = new Timeline()
  const o = white.split(' ')
  for (const cell of black.split(' ').flatMap((x, i) => [x, o[i]!]).map(transform)) {
    if (!timeline.dispatch({ type: 'place', actor: timeline.state.turn!.seat, row: Math.floor(cell / 15),
      col: cell % 15, at: timeline.index + 1 }).ok) throw Error('Invalid daily puzzle')
  }
  return { day, level, goal, record: timeline.record(), refreshMs: dayMs - local % dayMs,
    answers: answers.split(' ').map(transform), board: timeline.state.board }
}

async function submit(db: Database, id: string, input: Input, now: number) {
  const { answers, board, ...puzzle } = dailyPuzzle(now, input.level)
  const { day, level } = puzzle
  if (input.type === 'pick' && (input.day !== day || board.stoneAt(Math.floor(input.cell / 15), input.cell % 15))) return null
  const progress = await db.transaction(async query => {
    // A compare-and-set on attempts protects retries, double taps and concurrent tabs.
    if (input.type === 'start') {
      await query(`IF NOT EXISTS (SELECT 1 FROM dbo.daily_puzzles WITH (UPDLOCK,HOLDLOCK)
        WHERE userId=? AND puzzleDay=? AND [level]=?)
        INSERT dbo.daily_puzzles (userId,puzzleDay,[level]) VALUES (?,?,?)`, id, day, level, id, day, level)
    } else {
      await query(`DECLARE @won bit=?, @now datetime2(3)=SYSUTCDATETIME()
        UPDATE dbo.daily_puzzles SET attempts=attempts+1, lastCell=?,
          solvedAt=CASE WHEN @won=1 THEN @now END,
          elapsedMs=CASE WHEN @won=1 THEN DATEDIFF(millisecond,startedAt,@now) END
        WHERE userId=? AND puzzleDay=? AND [level]=? AND attempts=? AND solvedAt IS NULL`,
        Number(answers.includes(input.cell)), input.cell, id, day, level, input.expected)
    }
    const [row] = await query<Progress>(`SELECT attempts,lastCell,
      COALESCE(elapsedMs,DATEDIFF(millisecond,startedAt,SYSUTCDATETIME())) AS elapsedMs,
      CASE WHEN solvedAt IS NULL THEN 0 ELSE 1 END AS solved
      FROM dbo.daily_puzzles WHERE userId=? AND puzzleDay=? AND [level]=?`, id, day, level)
    return row
  })
  if (!progress) return null
  const [leaders, history] = await Promise.all([
    db.query<Result['leaders'][number]>(`SELECT TOP(10) u.username,p.attempts,p.elapsedMs,1000/p.attempts AS score
      FROM dbo.daily_puzzles p JOIN dbo.users u ON p.userId=u.id
      WHERE p.puzzleDay=? AND p.[level]=? AND p.solvedAt IS NOT NULL
      ORDER BY p.attempts,p.elapsedMs,p.solvedAt,p.userId`, day, level),
    db.query<Result['history'][number]>(`SELECT TOP(30) CONVERT(char(10),puzzleDay,23) AS [day],[level],
      attempts,elapsedMs,1000/attempts AS score FROM dbo.daily_puzzles
      WHERE userId=? AND solvedAt IS NOT NULL ORDER BY puzzleDay DESC,solvedAt DESC`, id),
  ])
  return dailyResultSchema.parse({ ...puzzle, ...progress, solved: !!progress.solved, leaders, history,
    score: progress.solved ? Math.floor(1000 / progress.attempts) : 0 })
}

export function dailyRoutes(app: FastifyInstance, db: Database | undefined, clock = Date.now) {
  app.post('/api/caro/daily', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    const session = await accountSession(db, sessionHash(request.headers))
    if (!session || !db) return reply.code(401).send({ error: 'session-required' })
    const input = dailyInputSchema.safeParse(request.body)
    if (!input.success) return reply.code(400).send({ error: 'invalid-input' })
    const result = await submit(db, session.user.id, input.data, clock())
    return result ?? reply.code(409).send({ error: 'stale-daily-puzzle' })
  })
}
