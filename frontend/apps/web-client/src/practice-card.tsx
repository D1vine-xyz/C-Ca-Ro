import { useEffect, useRef, useState } from 'react'
import { replay } from '@caro/game-core'
import { drawGrid, drawPieces, homeCamera, pixelAt, themes, viewFor } from '@caro/ui-kit'
import { useMatch } from './model'
import { gameRecordSchema, type GameRecord } from '@caro/shared-types'
import { historyPageSchema } from '@caro/shared-types/online'
import { TurnTablesChallenge, findInWorker } from './turn-tables'
import { exampleRecord } from './turn-example'
import { TurnShare } from './challenge'
import { apiFetch, nativeApp } from './mobile-server'
import { t } from './i18n'
import { DailyPuzzle } from './daily-puzzle'

export type TrainingGame = { record: GameRecord; prefix: GameRecord; move: number; matchId?: string }

async function practiceGame(signal: AbortSignal): Promise<TrainingGame | null> {
  async function get(path: string) {
    const response = await apiFetch(`/api/caro/matches${path}`, { signal }, { authenticated: true })
    if (!response.ok) throw new Error('History unavailable')
    return await response.json() as unknown
  }
  const page = historyPageSchema.parse(await get(''))
  for (const item of page.items) {
    if (item.outcome === 'draw' || item.outcome === 'abandoned') continue
    const record = gameRecordSchema.parse(await get('/' + item.id))
    const puzzle = await findInWorker(record, signal)
    if (puzzle) return { record, prefix: puzzle.prefix, move: puzzle.moveIndex, matchId: item.id }
  }
  const puzzle = await findInWorker(exampleRecord, signal)
  return puzzle && { record: exampleRecord, prefix: puzzle.prefix, move: puzzle.moveIndex }
}

function PositionPreview({ prefix }: { prefix: GameRecord }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const theme = useMatch(state => state.theme)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const game = replay(prefix)
    const { bounds } = game.board
    const rows = game.moves.map(p => p.row)
    const cols = game.moves.map(p => p.col)
    const span = Math.max(Math.max(...rows) - Math.min(...rows), Math.max(...cols) - Math.min(...cols)) + 3
    const zoom = Math.max(1, (Math.max(bounds.width, bounds.height) + 1.8) / span)
    const view = viewFor(320, 320, bounds, { ...homeCamera, zoom })
    const center = pixelAt(view, { row: (Math.max(...rows) + Math.min(...rows)) / 2, col: (Math.max(...cols) + Math.min(...cols)) / 2 })
    const crop = { ...view, x: view.x + 160 - center.x, y: view.y + 160 - center.y }
    drawGrid(ctx, crop, themes[theme])
    drawPieces(ctx, crop, themes[theme], game.moves, 1)
  }, [prefix, theme])
  return <canvas ref={canvas} width={320} height={320} aria-hidden="true" />
}

export function PracticeCard({ invite }: { invite: (game: TrainingGame) => void }) {
  const [source, setSource] = useState<TrainingGame | null>()
  const [run, retry] = useState(0)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setSource(undefined)
    void practiceGame(controller.signal).then(value => {
      if (!controller.signal.aborted) setSource(value)
    }).catch(() => { if (!controller.signal.aborted) setSource(null) })
    return () => controller.abort()
  }, [run])

  return <section className="arena-panel">
    <div className="practice-intro">
      {source && <PositionPreview prefix={source.prefix} />}
      <div><h2>{t('Đảo thế')}</h2>
      <p>{source === undefined ? t('Đang mở thử thách…') : !source ? t('Chưa tải được thế cờ.')
        : (source.matchId ? t('Từ ván của bạn') : t('Bài mẫu')) + ' · ' + t('Nước') + ' ' + source.move}</p></div>
    </div>
    {source === null && <button onClick={() => retry(n => n + 1)}>{t('Thử lại')}</button>}
    <div className="arena-buttons">
      {nativeApp && <DailyPuzzle />}
      {source && <button className="primary" onClick={() => setOpen(true)}>{t('Thử sức')}</button>}
      {source?.matchId && <button onClick={() => invite(source)}>{t('Thách bạn')}</button>}
    </div>
    {open && source && <TurnTablesChallenge record={source.record} prefix={source.prefix}
      renderShare={prefix => <TurnShare prefix={prefix} />} close={() => setOpen(false)} />}
  </section>
}
