import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { replay } from '@caro/game-core'
import type { Point } from '@caro/game-core'
import type { GameRecord } from '@caro/shared-types'
import type { TurnAttempt } from '@caro/ai-engine/turn-tables'
import { positionName } from '@caro/ui-kit'
import { BoardCanvas } from './board-canvas'
import { t } from './i18n'
import { useMatch } from './model'
import { findInWorker, tryInWorker } from './turn-tables-client'
import type { TurnLesson } from './turn-tables-client'
import './turn-tables.css'

export { findInWorker } from './turn-tables-client'

type Share = { renderShare?: ((prefix: GameRecord) => ReactNode) | undefined }
type EntryProps = Share & { record: GameRecord; onPlay?: () => void; fallback?: ReactNode }
type ChallengeProps = Share & { prefix: GameRecord; record?: GameRecord; close: () => void }
type LessonProps = Share & { lesson: TurnLesson; close: () => void }
type View = 'trial' | 'history' | 'solution'

function useLesson(record: GameRecord, inspect: boolean) {
  // Snapshot refreshes and timeline.record() can return fresh objects for the same moves.
  const key = JSON.stringify(record)
  const stable = useMemo(() => record, [key])
  const [result, setResult] = useState<{ source: GameRecord; lesson: TurnLesson | null }>()
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    void findInWorker(stable, signal, inspect).then(lesson => {
      if (!signal.aborted) setResult({ source: stable, lesson })
    }).catch(() => { if (!signal.aborted) setResult({ source: stable, lesson: null }) })
    return () => controller.abort()
  }, [stable, inspect])
  return result?.source === stable ? result.lesson : undefined
}

function TurnIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none"
    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 10a8.5 8.5 0 0 1 14.5-4.5L21 9m0-6v6h-6M21 14a8.5 8.5 0 0 1-14.5 4.5L3 15m0 6v-6h6"/>
  </svg>
}

export function TurnTablesEntry({ record, fallback, onPlay, renderShare }: EntryProps) {
  const lesson = useLesson(record, false)
  const [opened, setOpened] = useState<TurnLesson | null>(null)
  if (lesson === undefined) return null
  if (!lesson) return fallback ?? null
  return <>
    <button type="button" aria-haspopup="dialog" className="turn-entry" onClick={() => {
      setOpened(lesson)
      onPlay?.()
    }}><TurnIcon />{t('Đảo thế')}</button>
    {opened === lesson && <TurnDialog lesson={lesson} close={() => setOpened(null)} renderShare={renderShare}/>}
  </>
}

export function TurnTablesChallenge({ prefix, record, close, renderShare }: ChallengeProps) {
  const lesson = useLesson(record ?? prefix, !record)
  return <TurnDialog lesson={lesson} close={close} renderShare={renderShare}/>
}

function TurnDialog({ lesson, close, renderShare }: Omit<LessonProps, 'lesson'> & { lesson: TurnLesson | null | undefined }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  useEffect(() => {
    const current = dialog.current!
    current.showModal()
    return () => current.close()
  }, [])
  return <dialog className="turn-dialog" ref={dialog} aria-labelledby={heading} data-ready={!!lesson}
    onCancel={e => { e.stopPropagation(); e.preventDefault(); close() }}>
    <header className="turn-header">
      <h2 id={heading}><TurnIcon />{t('Đảo thế')}</h2>
      <button type="button" aria-label={t('Đóng')} onClick={close}>×</button>
    </header>
    {lesson ? <Puzzle lesson={lesson} renderShare={renderShare}/>
      : <p role="status">{lesson === null ? t('Liên kết thử thách bị thiếu hoặc không hợp lệ.') : t('Đang mở thử thách…')}</p>}
  </dialog>
}

const name = (stone: number) => stone === 1 ? 'X' : 'O'
const at = (point: Point) => positionName(point)

function Puzzle({ lesson, renderShare }: Omit<LessonProps, 'close'>) {
  const { theme, confirmTouch } = useMatch()
  const { prefix, history, moveIndex, goal, solutions } = lesson
  const [start] = useState(() => replay(prefix))
  const [view, setView] = useState<View>('trial')
  const [trial, setTrial] = useState<TurnAttempt | null>(null)
  const [late, setLate] = useState<TurnAttempt | null>(null)
  const [aim, setAim] = useState<Point | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const job = useRef<AbortController | null>(null)
  useEffect(() => () => job.current?.abort(), [])

  const original = view === 'history' ? history : null
  const attempt = late ?? (view === 'trial' ? trial : null)
  const actual = attempt ?? original
  const source = actual?.record ?? prefix
  const game = useMemo(() => source === prefix ? start : replay(source), [prefix, source, start])
  const enabled = view === 'trial' && !trial && !pending
  const solved = view === 'solution'
  const actor = name(start.turn!.stone!)
  const other = actor === 'X' ? 'O' : 'X'
  const move = late ? game.moves.at(-2) : game.moves[moveIndex - 1]
  const reply = late ? game.moves.at(-1) : game.moves[moveIndex]
  const points = actual?.threats ?? []
  const trap = !game.outcome && points.length > 1
  const markers = solved ? solutions.map(point => ({ ...point, label: '✓' }))
    : !game.outcome ? points.map(point => ({ ...point, label: '!' })) : []

  function switchTo(tab: View) {
    setView(tab)
    setLate(null)
    setError(false)
    setAim(null)
  }

  async function play(point: Point, followUp = false) {
    if (job.current || !(followUp ? trap : enabled)) return
    const controller = new AbortController()
    job.current = controller
    setAim(null)
    setError(false)
    setPending(true)
    try {
      const result = await tryInWorker(source, point, controller.signal)
      if (controller.signal.aborted) return
      if (followUp) setLate(result)
      else setTrial(result)
    } catch {
      if (!controller.signal.aborted) setError(true)
    } finally {
      if (!controller.signal.aborted) {
        job.current = null
        setPending(false)
      }
    }
  }

  const question = goal === 'win' ? t('Bạn sẽ thắng ở đâu?') : t('Bạn sẽ chặn ở đâu?')
  const prompt = goal === 'win' ? t('Tìm nước thắng ngay cho {stone}.', { stone: actor })
    : goal === 'block' ? t('Ngăn {stone} thắng ở lượt tới.', { stone: other })
    : t('Ngăn {stone} tạo hai đường thắng.', { stone: other })
  const label = solved ? t('Lời giải') : !actual ? question
    : attempt?.verdict === 'win' ? t('Thắng ngay')
    : attempt?.verdict === 'blocked' ? t('Đã chặn nước thắng kế tiếp')
    : late ? t('Chặn quá muộn')
    : original && !points.length ? t('Ván gốc')
    : t('Vẫn còn đe dọa')
  const detail = solved ? t('Các ô có dấu ✓ đều đạt mục tiêu.')
    : !actual ? prompt
    : attempt?.verdict === 'blocked' ? t('{cell} hóa giải đe dọa trước mắt. Ván cờ vẫn tiếp tục.', { cell: at(attempt.move) })
    : game.outcome?.kind === 'win' ? t('{stone} thắng tại {cell}.', {
      stone: name(game.moves.at(-1)!.player), cell: at(game.moves.at(-1)!),
    })
    : trap ? t('{stone} có thể thắng tại {a} hoặc {b}. Chặn một ô để thử.', {
      stone: other, a: at(points[0]!), b: at(points[1]!),
    }) : points.length ? t('{stone} có thể thắng tại {cell}.', { stone: other, cell: at(points[0]!) })
    : t('Hai nước trong ván gốc.')

  return <div className="turn-layout">
    <BoardCanvas game={game} round={moveIndex} theme={theme} confirmTouch={confirmTouch}
      enabled={enabled} aim={aim} onAim={setAim} onMove={point => void play(point)} markers={markers}
      hints={[]} heatmap={[]}/>
    <div className="turn-side">
      {history && <div role="group" className="turn-tabs" aria-label={t('Bàn cờ đang xem')}>
        <button type="button" disabled={pending} aria-pressed={view === 'trial'} onClick={() => switchTo('trial')}>{t('Bạn thử')}</button>
        <button type="button" disabled={pending} aria-pressed={view === 'history'} onClick={() => switchTo('history')}>{t('Ván gốc')}</button>
      </div>}
      <div className="turn-text" aria-live="polite" aria-atomic="true" data-verdict={attempt?.verdict}>
        <p className="turn-ply">
          <span className={'stone-token ' + actor.toLowerCase()}>{actor === 'X' ? '×' : '○'}</span>
          {t('Nước')} {move?.moveIndex ?? moveIndex}{move && <> · {at(move)}</>}
          {reply && <> <span aria-hidden="true">→</span> {name(reply.player)} {at(reply)}</>}
        </p>
        <h3>{label}</h3>
        <p>{detail}</p>
        {solved && <strong className="turn-points">{solutions.map(at).join(' · ')}</strong>}
        {pending && <p>{t('Đang kiểm tra…')}</p>}
        {error && <p role="alert">{t('Nước đi chưa hợp lệ. Hãy chọn lại.')}</p>}
      </div>
      {trap && <div className="turn-defences">{points.slice(0, 2).map(point =>
        <button key={at(point)} type="button" disabled={pending} onClick={() => void play(point, true)}>
          {t('Chặn {cell}', { cell: at(point) })}
        </button>)}</div>}
      <div className="turn-actions">
        {enabled && aim && <button className="primary" type="button" onClick={() => void play(aim)}>{t('Đánh {cell}', { cell: at(aim) })}</button>}
        {(solved || actual) && <button type="button" className="primary" disabled={pending} onClick={() => {
          switchTo('trial')
          setTrial(null)
        }}>{t('Thử lại')}</button>}
        {!solved && <button type="button" disabled={pending} onClick={() => switchTo('solution')}>{t('Xem lời giải')}</button>}
      </div>
      {renderShare?.(prefix)}
    </div>
  </div>
}
