import { useEffect, useMemo, useRef, useState } from 'react'
import type { z } from 'zod'
import { replay } from '@caro/game-core'
import type { Point } from '@caro/game-core'
import { dailyResultSchema } from '@caro/shared-types'
import { positionName } from '@caro/ui-kit'
import { BoardCanvas } from './board-canvas'
import { Dialog } from './dialogs'
import { t, useLocale } from './i18n'
import { apiFetch } from './mobile-server'
import { useMatch } from './model'
import './turn-tables.css'
import './daily-puzzle.css'

type Daily = z.infer<typeof dailyResultSchema>
const levels = { 1: 'Dễ', 2: 'Vừa', 3: 'Khó' }
const goals = {
  win: 'X thắng ngay ở đâu?', block: 'Dùng X chặn mọi nước thắng của O.',
  fork: 'Tạo hai ô thắng cho X ở lượt sau.', defuse: 'Dùng X phá bẫy nước đôi của O.',
}

function duration(ms: number) {
  const sec = Math.floor(ms / 1000)
  return [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60].slice(sec < 3600 ? 1 : 0)
    .map(n => String(n).padStart(2, '0')).join(':')
}

function RunningTime({ elapsed }: { elapsed: number }) {
  const [ms, setMs] = useState(elapsed)
  useEffect(() => {
    const start = Date.now() - elapsed
    setMs(elapsed)
    const timer = window.setInterval(() => setMs(Date.now() - start), 1000)
    return () => clearInterval(timer)
  }, [elapsed])
  return <span>{duration(ms)}</span>
}

function ShareResult({ puzzle }: { puzzle: Daily }) {
  const [status, setStatus] = useState<'ready' | 'copied' | 'manual'>('ready')
  const text = ['Caro Omni', t('Thế cờ hôm nay'), puzzle.day, t(levels[puzzle.level]),
    t('{n} điểm', { n: puzzle.score }), t('{n} lần thử', { n: puzzle.attempts }), duration(puzzle.elapsedMs)].join(' · ')
  async function share() {
    try {
      if (navigator.share) await navigator.share({ text })
      else { await navigator.clipboard.writeText(text); setStatus('copied') }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setStatus('manual')
    }
  }
  return <>
    <button type="button" className="primary" onClick={() => void share()}>{t('Chia sẻ kết quả')}</button>
    {status === 'manual' && <textarea rows={3} readOnly aria-label={t('Chia sẻ kết quả')}
      value={text} onFocus={e => e.currentTarget.select()}/>}
    {status === 'copied' && <p role="status">{t('Đã sao chép kết quả.')}</p>}
  </>
}

function Ranking({ puzzle }: { puzzle: Daily }) {
  const [history, setHistory] = useState(false)
  const list = history ? puzzle.history : puzzle.leaders
  return <>
    <div className="turn-tabs">
      <button type="button" aria-pressed={!history} onClick={() => setHistory(false)}>{t('Top 10 hôm nay')}</button>
      <button type="button" aria-pressed={history} onClick={() => setHistory(true)}>{t('Bài đã giải')}</button>
    </div>
    <div className="daily-list">
      {list.length === 0 && <p>{t('Chưa có kết quả.')}</p>}
      {list.map((row, i) => <div key={i}>
        <span>{'username' in row ? (i + 1) + '. ' + row.username : row.day + ' · ' + t(levels[row.level])}</span>
        <b>{row.score}</b><span>{duration(row.elapsedMs)}</span>
      </div>)}
    </div>
    <small>{t('Điểm = 1.000 ÷ số lần thử. Bằng điểm, ai nhanh hơn sẽ xếp trên.')}</small>
  </>
}

function PlayDaily({ level }: { level: Daily['level'] }) {
  const theme = useMatch(state => state.theme)
  const confirmTouch = useMatch(state => state.confirmTouch)
  const [aim, setAim] = useState<Point | null>(null)
  const [puzzle, setPuzzle] = useState<Daily>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const job = useRef<AbortController | null>(null)
  const game = useMemo(() => puzzle && replay(puzzle.record), [puzzle])

  async function load(pick?: { puzzle: Daily; point: Point }) {
    if (pick && job.current) return
    job.current?.abort()
    const controller = new AbortController()
    job.current = controller
    const timeout = window.setTimeout(() => controller.abort(), 12_000)
    setBusy(true)
    setAim(null)
    setError(false)
    try {
      const body = pick ? { type: 'pick', level, day: pick.puzzle.day, expected: pick.puzzle.attempts,
        cell: pick.point.row * 15 + pick.point.col } : { type: 'start', level }
      const response = await apiFetch('/api/caro/daily', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal,
      }, { authenticated: true })
      if (job.current !== controller) return
      if (response.status === 409 && pick) { void load(); return }
      if (!response.ok) throw Error('Daily puzzle unavailable')
      const result = dailyResultSchema.parse(await response.json() as unknown)
      if (job.current === controller) setPuzzle(result)
    } catch {
      if (job.current === controller) setError(true)
    } finally {
      window.clearTimeout(timeout)
      if (job.current === controller) { job.current = null; setBusy(false) }
    }
  }

  useEffect(() => {
    void load()
    return () => { job.current?.abort(); job.current = null }
  }, [])
  useEffect(() => {
    if (!puzzle) return
    const timer = window.setTimeout(() => void load(), puzzle.refreshMs + 100)
    return () => clearTimeout(timer)
  }, [puzzle])

  if (error) return <p role="alert">{t('Chưa tải được thế cờ.')} <button type="button" onClick={() => void load()}>{t('Thử lại')}</button></p>
  if (!puzzle || !game) return <p role="status">{t('Đang mở thử thách…')}</p>
  const last = puzzle.lastCell === null ? null : { row: Math.floor(puzzle.lastCell / 15), col: puzzle.lastCell % 15 }
  return <div className="daily-play">
    <div className="turn-text daily-goal">
      <p>{puzzle.day} · {t('Đổi bài lúc 0 giờ Việt Nam.')}</p>
      <h3>{t(goals[puzzle.goal])}</h3>
    </div>
    <BoardCanvas game={game} round={Date.parse(puzzle.day)} theme={theme} confirmTouch={confirmTouch}
      enabled={!busy && !puzzle.solved} aim={aim} onAim={setAim} hints={[]} heatmap={[]}
      markers={last ? [{ ...last, label: puzzle.solved ? '✓' : '×' }] : []}
      onMove={point => void load({ puzzle, point })}/>
    <aside className="turn-side">
      <div className="daily-stats">
        <strong>{t('{n} lần thử', { n: puzzle.attempts })}</strong>
        {puzzle.solved ? duration(puzzle.elapsedMs) : <RunningTime elapsed={puzzle.elapsedMs}/>}
      </div>
      <div role="status">{busy ? t('Đang kiểm tra…') : last &&
        <strong>{positionName(last)} · {puzzle.solved ? t('Đúng rồi!') + ' ' + t('{n} điểm', { n: puzzle.score }) : t('Thử một ô khác nhé.')}</strong>}</div>
      {puzzle.solved ? <ShareResult puzzle={puzzle}/> : aim && <button type="button" className="primary"
        disabled={busy} onClick={() => void load({ puzzle, point: aim })}>{t('Đánh {cell}', { cell: positionName(aim) })}</button>}
      <Ranking puzzle={puzzle}/>
    </aside>
  </div>
}

export function DailyPuzzle() {
  useLocale()
  const [open, setOpen] = useState(false)
  const [level, setLevel] = useState<Daily['level']>(1)
  return <>
    <button type="button" aria-haspopup="dialog" className="turn-entry" onClick={() => setOpen(true)}>
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-12 5 2 2 4-4"/>
      </svg>{t('Thế cờ hôm nay')}
    </button>
    {open && <Dialog className="turn-dialog daily-dialog" name={t('Thế cờ hôm nay')} close={() => setOpen(false)}>
      <div className="turn-tabs daily-levels">
        {([1, 2, 3] as const).map(n => <button type="button" key={n} aria-pressed={n === level}
          onClick={() => setLevel(n)}>{t(levels[n])}</button>)}
      </div>
      <PlayDaily key={level} level={level}/>
    </Dialog>}
  </>
}
