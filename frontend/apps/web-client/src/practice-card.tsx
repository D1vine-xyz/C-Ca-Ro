import { useEffect, useState } from 'react'
import { gameRecordSchema, type GameRecord } from '@caro/shared-types'
import { historyPageSchema } from '@caro/shared-types/online'
import { TurnTablesChallenge, findInWorker } from './turn-tables'
import { exampleRecord } from './turn-example'
import { TurnShare } from './challenge'
import { apiFetch } from './mobile-server'
import { t } from './i18n'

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
    <div><h2>{t('Đảo thế')}</h2>
      <p>{source === undefined ? t('Đang mở thử thách…') : !source ? t('Chưa tải được thế cờ.')
        : (source.matchId ? t('Từ ván của bạn') : t('Bài mẫu')) + ' · ' + t('Nước') + ' ' + source.move}</p>
    </div>
    {source === null && <button onClick={() => retry(n => n + 1)}>{t('Thử lại')}</button>}
    {source && <div className="arena-buttons">
      <button className="primary" onClick={() => setOpen(true)}>{t('Thử sức')}</button>
      {source.matchId && <button onClick={() => invite(source)}>{t('Thách bạn')}</button>}
    </div>}
    {open && source && <TurnTablesChallenge record={source.record} prefix={source.prefix}
      renderShare={prefix => <TurnShare prefix={prefix} />} close={() => setOpen(false)} />}
  </section>
}
