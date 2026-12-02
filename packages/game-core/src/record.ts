import { boardSizeSchema, signedRecordSchema } from '@caro/shared-types'
import type { GameRecord } from '@caro/shared-types'
import { defaultConfig } from './game.js'
import type { GameState, MoveRecord } from './game.js'
import { RecordError, Timeline } from './timeline.js'

const coordinates = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

export interface SignedRecord {
  readonly record: GameRecord
  readonly keyId: string
  readonly signature: string
}

export type RecordSigner = (payload: string) => Promise<string>
export type RecordVerifier = (keyId: string, payload: string, signature: string) => Promise<boolean>

function parseJSON(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new RecordError('Invalid JSON')
  }
}

export function exportJSON(record: GameRecord): string {
  return JSON.stringify(Timeline.fromRecord(record).record())
}

export function importJSON(text: string): Timeline {
  return Timeline.fromRecord(parseJSON(text))
}

function signingPayload(record: GameRecord, keyId: string): string {
  return JSON.stringify(['caro-omni:record:v1', keyId, record])
}

export async function signRecord(record: GameRecord, keyId: string, sign: RecordSigner): Promise<SignedRecord> {
  const canonical = Timeline.fromRecord(record).record()
  const signature = await sign(signingPayload(canonical, keyId))
  if (!signedRecordSchema.safeParse({ record: canonical, keyId, signature }).success) {
    throw new RecordError('Invalid signature envelope')
  }
  return Object.freeze({ record: canonical, keyId, signature })
}

export async function verifySignedRecord(input: unknown, verify: RecordVerifier): Promise<boolean> {
  const parsed = signedRecordSchema.safeParse(input)
  if (!parsed.success) return false
  const { record, keyId, signature } = parsed.data
  let canonical: GameRecord
  try {
    canonical = Timeline.fromRecord(record).record()
  } catch {
    return false
  }
  return verify(keyId, signingPayload(canonical, keyId), signature)
}

function moveValues(state: GameState): readonly string[] {
  const { minRow, minCol, width, height } = state.board.bounds
  if (width > coordinates.length || height > coordinates.length) {
    throw new RecordError('SGF supports a board of at most 52×52; use JSON for larger boards')
  }
  return state.moves.map(({ row, col, player }: MoveRecord) =>
    (player === 1 ? 'B' : 'W') + coordinates[col - minCol]! + coordinates[row - minRow]!)
}

export function exportSGF(record: GameRecord): string {
  const timeline = Timeline.fromRecord(record)
  const { state } = timeline
  const { width, height } = state.board.bounds
  const moves = moveValues(state).map((move) => ';' + move[0] + '[' + move.slice(1) + ']').join('')
  const size = width === height ? String(width) : width + ':' + height
  const metadata = JSON.stringify(timeline.record()).replace(/[\\\]]/g, (char) => '\\' + char)
  return '(;FF[4]GM[4]CA[UTF-8]AP[CaroOmni:1]SZ[' + size + ']CJ[' + metadata + ']' + moves + ')'
}

function parseSGF(text: string): readonly ReadonlyMap<string, readonly string[]>[] {
  const tokens = /\s*(\(|\)|;|[A-Z]+|\[(?:\\[\s\S]|[^\]\\])*\])/gy
  const input = text.trim()
  const next = () => tokens.exec(input)?.[1]
  const nodes: Map<string, string[]>[] = []
  if (next() !== '(') throw new RecordError('Expected an SGF game tree')
  let token = next()
  while (token === ';') {
    const properties = new Map<string, string[]>()
    nodes.push(properties)
    token = next()
    while (token && /^[A-Z]+$/.test(token)) {
      const key = token
      if (properties.has(key)) throw new RecordError('Duplicate SGF property')
      const values: string[] = []
      token = next()
      while (token?.startsWith('[')) {
        values.push(token.slice(1, -1).replace(/\\(?:\r\n|\n\r|\r|\n)|\\([\s\S])/g, (_match, char?: string) => char ?? ''))
        token = next()
      }
      if (values.length === 0) throw new RecordError('Missing SGF property value')
      properties.set(key, values)
    }
  }
  if (token !== ')' || tokens.lastIndex !== input.length || nodes.length === 0) {
    throw new RecordError('Expected a single linear SGF game tree')
  }
  return nodes
}

function property(node: ReadonlyMap<string, readonly string[]>, key: string): string | undefined {
  const values = node.get(key)
  if (values && values.length !== 1) throw new RecordError('Expected one value for ' + key)
  return values?.[0]
}

function importMoves(nodes: readonly ReadonlyMap<string, readonly string[]>[]): string[] {
  return nodes.flatMap((node) => {
    if (node.has('AB') || node.has('AW') || node.has('AE')) {
      throw new RecordError('SGF setup stones are unsupported')
    }
    const b = property(node, 'B')
    const w = property(node, 'W')
    if (b === undefined && w === undefined) return []
    const value = b ?? w!
    if ((b !== undefined && w !== undefined) || !/^[a-zA-Z]{2}$/.test(value)) {
      throw new RecordError('Invalid SGF move')
    }
    return [(b === undefined ? 'W' : 'B') + value]
  })
}

export function importSGF(text: string): Timeline {
  const nodes = parseSGF(text)
  const root = nodes[0]!
  if (property(root, 'FF') !== '4' || property(root, 'GM') !== '4') {
    throw new RecordError('Expected SGF FF[4] GM[4] for Gomoku/Caro')
  }
  const size = property(root, 'SZ')
  const metadata = property(root, 'CJ')
  const moves = importMoves(nodes)
  if (metadata !== undefined) {
    const timeline = importJSON(metadata)
    const { width, height } = timeline.state.board.bounds
    const expectedSize = width === height ? String(width) : width + ':' + height
    if (size !== expectedSize || moveValues(timeline.state).join(' ') !== moves.join(' ')) {
      throw new RecordError('SGF moves or board size differ from the embedded Caro record')
    }
    return timeline
  }

  if (size !== '15' && size !== '19' && size !== '20') throw new RecordError('Unsupported SGF board size')
  const boardSize = boardSizeSchema.parse(Number(size))
  const timeline = new Timeline({ ...defaultConfig, board: { kind: 'fixed', size: boardSize }, rules: { kind: 'standard' } })
  for (const [i, move] of moves.entries()) {
    const black = move[0] === 'B'
    if (black !== (i % 2 === 0)) throw new RecordError('SGF moves must alternate black and white')
    const applied = timeline.dispatch({
      type: 'place',
      actor: black ? 'first' : 'second',
      row: coordinates.indexOf(move[2]!),
      col: coordinates.indexOf(move[1]!),
      at: i,
    })
    if (!applied.ok) throw new RecordError('Invalid SGF move: ' + applied.error)
  }
  return timeline
}
