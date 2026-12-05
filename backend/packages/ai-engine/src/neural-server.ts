import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { RecordError, replay } from '@caro/game-core'
import { aiRequestSchema } from './protocol.js'
import { neuralLimits } from './levels.js'
import { neuralRule, usesNeuralEngine } from './neural.js'

const directory = fileURLToPath(new URL('../../../../.cuda-runtime/alphagomoku/', import.meta.url))
const executable = join(directory, 'pbrain-AlphaGomoku_cuda.exe')

function launch() {
  const config: unknown = JSON.parse(readFileSync(join(directory, 'omni.json'), 'utf8'))
  const depthLimit = typeof config === 'object' && config !== null && 'protocol' in config && config.protocol === 'extended_gomocup'
  const child = spawn(executable, ['--load-config', 'omni.json'], { cwd: directory, windowsHide: true, stdio: ['pipe','pipe','ignore'] })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  let failure: Error | undefined
  child.on('error', error => { failure = error })
  child.stdin.on('error', error => { failure = error })
  async function next() {
    const line = await lines.next()
    if (failure || line.done) throw failure ?? new Error('AlphaGomoku disconnected')
    if (/^(ERROR|UNKNOWN)/.test(line.value)) throw new Error('AlphaGomoku rejected the position')
    return line.value.trim()
  }
  return { child, next, depthLimit }
}

export function createNeuralEngine() {
  let engine: ReturnType<typeof launch> | undefined
  let idle: NodeJS.Timeout | undefined
  let occupied = false
  const close = () => {
    clearTimeout(idle)
    engine?.child.kill()
    engine = undefined
  }
  async function respond(input: unknown) {
    const request = aiRequestSchema.safeParse(input)
    if (!request.success || request.data.record.commands.length > 1024) return { status: 400, body: { error: 'invalid-request' } }
    const { difficulty, record, requestId } = request.data
    // Reject unsupported board types before replaying a client-supplied record.
    if (record.config.board.kind !== 'fixed' || !usesNeuralEngine(difficulty))
      return { status: 422, body: { error: 'unsupported' } }
    if (occupied) return { status: 429, body: { error: 'busy' } }
    if (!existsSync(executable) || !existsSync(join(directory, 'omni.json'))) return { status: 503, body: { error: 'not-installed' } }
    occupied = true
    clearTimeout(idle)
    const timeout = setTimeout(close, 12_000)
    try {
      const game = replay(record)
      const rule = neuralRule(game, difficulty)
      if (rule === null) return { status: 422, body: { error: 'unsupported' } }
      engine ??= launch()
      const { child, next } = engine
      child.stdin.write('START ' + game.config.board.size + '\n')
      while (await next() !== 'OK') { /* engine may emit informational messages */ }
      const limit = neuralLimits[difficulty]
      const commands = ['INFO rule ' + rule, 'INFO timeout_turn ' + limit.timeMs, 'INFO time_left 600000']
      if (engine.depthLimit) commands.push('INFO max_depth ' + limit.depth)
      if (game.moves.length) {
        commands.push('BOARD')
        for (const move of game.moves)
          commands.push([move.col, move.row, move.player === game.turn?.stone ? 1 : 2].join(','))
        commands.push('DONE')
      } else commands.push('BEGIN')
      child.stdin.write(commands.join('\n') + '\n')
      for (;;) {
        const match = /^(\d+),(\d+)$/.exec(await next())
        if (!match) continue
        const col = Number(match[1]), row = Number(match[2])
        if (col >= game.config.board.size || row >= game.config.board.size || game.board.stoneAt(row,col) !== 0)
          throw new Error('AlphaGomoku returned an illegal move')
        return { status: 200, body: { requestId, engine: 'AlphaGomoku-CUDA', action: { type: 'place', row, col } } }
      }
    } catch (error) {
      close()
      if (error instanceof RecordError) return { status: 400, body: { error: 'invalid-record' } }
      console.error('AlphaGomoku search failed:', error)
      return { status: 502, body: { error: 'engine-failed' } }
    } finally {
      clearTimeout(timeout)
      occupied = false
      idle = setTimeout(close, 60_000)
      idle.unref()
    }
  }
  return { close, respond }
}
