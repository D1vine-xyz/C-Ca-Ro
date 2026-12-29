import { t } from './i18n'
import { useEffect, useRef, useState } from 'react'
import { applyCommand, Timeline } from '@caro/game-core'
import type { GameState, Point } from '@caro/game-core'
import type { Difficulty, AiAction } from '@caro/ai-engine'
import type { GameRecord, Seat } from '@caro/shared-types'
import { positionName } from '@caro/ui-kit'
import { BoardCanvas } from './board-canvas'
import { neuralAction, runSearch } from './bot'
import { matchOwnerKey, useMatch } from './model'
import { Dialog } from './dialogs'
import { labels, ReviewInsights, useReview } from './review-insights'
import { readBook, toggleFixed } from './review-book'
import type { Book } from './review-book'

export interface ReviewStart { record: GameRecord; initialMove: number }

export function MistakeBook() {
  const [items, setItems] = useState<Book>()
  const [failed, setFailed] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const [review, setReview] = useState<ReviewStart>()
  function refresh(record?: GameRecord, move?: number) {
    setInvalid(false)
    const owner = matchOwnerKey()
    if (!owner) return
    try {
      setItems(record && move ? toggleFixed(owner, record, move) : readBook(owner))
      setFailed(false)
    } catch { setItems([]); setFailed(true) }
  }
  function practice(record: GameRecord, move: number) {
    try {
      if (Timeline.fromRecord(record).state.moves.length < move) throw new Error('Missing move')
      setInvalid(false)
      setReview({record, initialMove:move})
    } catch { setInvalid(true) }
  }
  return <>
    <button type="button" onClick={() => refresh()}>{t('Sổ tay sai lầm')}</button>
    {items && !review && <Dialog name={t('Sổ tay sai lầm')} close={() => setItems(undefined)}>
      <p>{t('Lưu trên thiết bị này sau khi phân tích tối đa 12 ván gần nhất có sai lầm.')}</p>
      {invalid && <p role="alert">{t('Biên bản ván đấu không hợp lệ.')}</p>}
      {failed ? <p role="alert">{t('Không lưu được sổ tay trên trình duyệt này.')}</p> :
        !items.length && <p>{t('Chưa có thế cờ cần luyện.')}</p>}
      {items.map(({record, errors}, i) => <section key={i} className="review-book-group">
        <h3>{new Date(record.startedAt).toLocaleString(document.documentElement.lang)}</h3>
        {errors.map(({move, grade, fixed}) => <div key={move}>
          <button type="button" onClick={() => practice(record, move)}>{t('Luyện lại')} · {move} · {t(labels[grade])}</button>
          <label><input type="checkbox" checked={fixed} onChange={() => refresh(record, move)} />{t('Đã khắc phục')}</label>
        </div>)}
      </section>)}
    </Dialog>}
    {review && <PostgameReview {...review} practice difficulty="tactical" close={() => setReview(undefined)} />}
  </>
}

export function suggestedMove(game: GameState, seat?: Seat): number {
  const loss = game.outcome?.kind === 'win' ? (game.outcome.winner === 'first' ? 'second' : 'first') : undefined
  return [...game.moves].reverse().find(move => move.actor === (seat ?? loss))?.moveIndex ?? game.moves.length
}

type ReviewAction = AiAction | { type: 'extend-opening' }

function readMoves(record: GameRecord) {
  const replay = new Timeline(record.config, record.startedAt)
  return record.commands.flatMap((command, index) => {
    const before = replay.state.moves.length
    const result = replay.dispatch(command)
    if (!result.ok) throw new Error(t("Biên bản ván đấu không hợp lệ."))
    const move = result.state.moves[before]
    return move ? [{ move, index }] : []
  })
}
type ReviewMove = ReturnType<typeof readMoves>[number]
const mark = (stone: number) => stone === 1 ? 'X' : 'O'

export function PostgameReview({ record, initialMove, difficulty, close, seat = 'spectator', matchId, practice }: {
  practice?: boolean
  seat?: Seat | 'both' | 'spectator'; matchId?: string
  record: GameRecord; initialMove: number; difficulty: Difficulty; close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [moves] = useState(() => readMoves(record))
  const [selected, setSelected] = useState(Math.max(0, Math.min(moves.length - 1, initialMove - 1)))
  const [attempt, setAttempt] = useState(0)
  const [hidden, setHidden] = useState(practice)
  const analysis = useReview(record, seat, matchId)
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  const entry = moves[selected]
  return <dialog className="review-dialog" ref={dialog} aria-labelledby="review-title" onCancel={event => { event.stopPropagation(); event.preventDefault(); close() }}>
    <header className="dialog-head"><h2 id="review-title">{t("Phân tích AI")}</h2>
      <button type="button" onClick={close} aria-label={t("Đóng phân tích")}>×</button></header>
    {!entry ? <p>{t('Ván chưa có nước đi')}</p> : <>
    {hidden ? <button type="button" onClick={() => setHidden(false)}>{t('Lời giải')}</button> :
      <ReviewInsights analysis={analysis} selected={selected} choose={setSelected} count={moves.length} />}
    <label className="review-picker">{t("Chọn nước muốn đánh lại")} <select value={selected} onChange={event => setSelected(Number(event.target.value))}>
        {moves.map(({move}, i) => <option key={i} value={i}>{t("Nước")} {move.moveIndex} · {mark(move.player)} · {positionName(move)}
          {!hidden && analysis.ratings?.[i] ? ' · ' + t(labels[analysis.ratings[i]!.grade]) : ''}</option>)}
      </select>
    </label>
    <ReviewPosition key={selected + '-' + attempt} record={record} entry={entry} difficulty={difficulty}
      hint={hidden ? null : analysis.ratings?.[selected]?.alternative ?? null}
      restart={() => setAttempt(value => value + 1)} />
    </>}
  </dialog>
}

function ReviewPosition({ record, entry, difficulty, restart, hint }: {
  hint: Point | null
  record: GameRecord; entry: ReviewMove; difficulty: Difficulty; restart: () => void
}) {
  const { theme, confirmTouch } = useMatch()
  const [{ branch, original }] = useState(() => {
    const branch = Timeline.fromRecord({ ...record, commands: record.commands.slice(0, entry.index) })
    const actual = applyCommand(branch.state, record.commands[entry.index]!)
    if (!actual.ok) throw new Error(t("Không đọc được nước đã đánh."))
    return { branch, original: actual.state }
  })
  const [game, setGame] = useState(branch.state)
  const [showOriginal, setShowOriginal] = useState(false)
  const [aim, setAim] = useState<Point | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const human = entry.move.actor
  const active = game.turn
  const humanTurn = active?.seat === human
  const playable = !showOriginal && humanTurn && active?.stone != null
  const played = game.moves.slice(entry.move.moveIndex - 1)

  function issue(action: ReviewAction, expected: GameState) {
    if (expected !== branch.state || !expected.turn) return
    // Freeze analysis time at the fork, including when replaying a timed match.
    const result = branch.dispatch({ ...action, actor: expected.turn.seat, at: expected.lastEventAt })
    if (!result.ok) { setError('Nước đi chưa hợp lệ. Hãy chọn lại.'); return }
    setAim(null)
    setError('')
    setGame(result.state)
  }

  useEffect(() => {
    if (showOriginal || !game.turn || game.turn.seat === human) return
    const controller = new AbortController()
    const signal = controller.signal
    async function reply() {
      const position = branch.record()
      const neural = await neuralAction(game, position, difficulty, signal)
      const action = neural ?? (await runSearch(position, difficulty, signal)).action
      if (signal.aborted) return
      if (!action) throw new Error(t("Không tìm được nước đáp."))
      issue(action, game)
    }
    void reply().catch(() => { if (!signal.aborted) setError('Máy chưa trả được nước đáp.') })
    return () => controller.abort()
  }, [branch, game, difficulty, human, retry, showOriginal])

  const status = showOriginal ? t('Nước đã đánh: {stone} tại {cell}', { stone: mark(entry.move.player), cell: positionName(entry.move) })
    : game.outcome?.kind === 'draw' ? t("Nhánh thử kết thúc hòa.")
    : game.outcome?.kind === 'win' ? (game.outcome.winner === human ? t("Bạn thắng trong nhánh thử.") : t("Máy thắng trong nhánh thử."))
    : humanTurn ? (active?.stone ? t('Chọn ô cho quân {stone}.', { stone: mark(active.stone) }) : t("Chọn màu quân trong nhánh thử."))
    : t(error || 'Máy đang tính nước đáp…')
  return <>
    <div className="review-switch" role="group" aria-label={t("Bàn cờ đang xem")}>
      <button type="button" aria-pressed={!showOriginal} onClick={() => setShowOriginal(false)}>{t("Nhánh thử")}</button>
      <button type="button" aria-pressed={showOriginal} onClick={() => { setShowOriginal(true); setAim(null) }}>{t("Ván thật")}</button>
    </div>
    <div className="review-content">
      <div><BoardCanvas game={showOriginal ? original : game} round={entry.index} theme={theme}
        enabled={playable} confirmTouch={confirmTouch} aim={aim} hints={[]} heatmap={[]}
        markers={hint && !played.length && !showOriginal ? [{ ...hint, label: 'AI' }] : undefined}
        onAim={setAim} onMove={point => issue({type:'place',...point}, game)} />
        {playable && aim && <button type="button" className="primary confirm" onClick={() => issue({type:'place',...aim}, game)}>{t("Đánh")} {positionName(aim)}</button>}
      </div>
      <section className="review-notes">
        <p role="status">{status}</p>
        {!showOriginal && humanTurn && active?.stone === null && <div className="opening-actions">
          <button type="button" onClick={() => issue({type:'choose-color',stone:1},game)}>{t("Chọn X")}</button>
          <button type="button" onClick={() => issue({type:'choose-color',stone:2},game)}>{t("Chọn O")}</button>
          {game.phase === 'second-choice' && <button type="button" onClick={() => issue({type:'extend-opening'},game)}>{t("Đặt thêm hai quân")}</button>}
        </div>}
        {!showOriginal && error && (!humanTurn ?
          <button type="button" onClick={() => { setError(''); setRetry(n => n+1) }}>{t("Thử lại lượt máy")}</button> : <p role="alert">{t(error)}</p>)}
        {!showOriginal && played.length > 0 && <ol className="review-moves" start={entry.move.moveIndex} aria-label={t("Nước trong nhánh thử")}>
          {played.map(move => <li key={move.moveIndex}>{move.actor === human ? t("Bạn") : t("Máy")} · {mark(move.player)} · {positionName(move)}</li>)}
        </ol>}
        {played.length > 0 && <button type="button" onClick={restart}>{t("Thử lại từ nước")} {entry.move.moveIndex}</button>}
      </section>
    </div>
  </>
}
