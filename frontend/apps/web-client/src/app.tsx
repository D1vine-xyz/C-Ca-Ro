import { t } from './i18n'
import { useEffect, useRef, useState } from 'react'
import { clockAt } from '@caro/game-core'
import type { GameState, Point } from '@caro/game-core'
import type { GameCommand, Seat, Stone } from '@caro/shared-types'
import { playBotTurn } from '@caro/ai-engine'
import type { AiAction, SearchResult } from '@caro/ai-engine'
import { CudaSearchError, neuralAction, runSearch, useCuda } from './bot'
import { MistakeBook, PostgameReview, suggestedMove } from './postgame-review'
import type { ReviewStart } from './postgame-review'
import { positionName } from '@caro/ui-kit'
import { ChallengeShare, TurnShare } from './challenge'
import { TurnTablesEntry } from './turn-tables'
import { ResultPanel, useResultPanel } from './result-panel'
import { MatchRecap } from './match-recap'
import type { GameRecord } from '@caro/shared-types'
import { BoardCanvas } from './board-canvas'
import { PlayNav } from './play-nav'
import { SettingsDialog, SetupDialog, difficultyLabels, ruleLabels } from './dialogs'
import { playStone, unlockAudio } from './audio'
import { dispatch, historyMove, preferences, start, tell, useHint, useMatch } from './model'
import type { MatchSetup, Mode } from './model'
import { nativeApp, useServerOrigin } from './mobile-server'

type PlayerCommand = Exclude<GameCommand, { type: 'tick' }>
type Action = AiAction | { type: 'extend-opening' }
const opposite = (seat: Seat): Seat => seat === 'first' ? 'second' : 'first'
const timeFor = (game: GameState): number => Math.max(Date.now() - useMatch.getState().clockOffset, game.lastEventAt)
function stoneOf(game: GameState, seat: Seat): Stone | null {
  return game.firstStone === null ? null : seat === 'first' ? game.firstStone : game.firstStone === 1 ? 2 : 1
}

function matchText(game: GameState, mode: Mode, withReason = true): string {
  const result = game.outcome
  const turn = game.turn
  if (result?.kind === 'draw') return t("Ván hòa")
  if (result?.kind === 'win') {
    const winnerStone = stoneOf(game, result.winner)
    const winner = mode === 'ai' ? (result.winner === 'first' ? t("Bạn thắng") : t("Máy thắng"))
      : winnerStone === null ? (result.winner === 'first' ? t("Người chơi 1 thắng") : t("Người chơi 2 thắng"))
        : (winnerStone === 2 ? t("Quân O thắng") : t("Quân X thắng"))
    return withReason && result.reason === 'timeout' ? t('{winner} do hết giờ', { winner }) : winner
  }
  if (turn?.stone === null) return t("Chọn màu quân")
  if (mode === 'ai') return turn?.seat === 'second' ? t("Máy đang suy nghĩ") : t("Đến lượt bạn")
  return turn?.stone === 2 ? t("Đến lượt quân O") : t("Đến lượt quân X")
}

function Player({ game, seat, label, className }: { game: GameState; seat: Seat; label: string; className: string }) {
  const needsClock = game.config.clock.kind !== 'unlimited'
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!needsClock || game.turn?.seat !== seat) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 125)
    return () => window.clearInterval(timer)
  }, [needsClock, game.turn, seat])
  const stone = stoneOf(game, seat)
  const offset = useMatch(state => state.clockOffset)
  const milliseconds = clockAt(game, seat, now - offset)
  const seconds = Math.ceil((milliseconds ?? 0) / 1000)
  return <div className={'player ' + className + (game.turn?.seat === seat ? ' active' : '')}>
    <span className={'stone-token ' + (stone === 2 ? 'o' : 'x')} aria-hidden="true">{stone === 1 ? '×' : stone === 2 ? '○' : '·'}</span>
    <strong>{label}</strong>
    {milliseconds !== null && <strong className="clock" aria-label={t("Thời gian còn lại")}>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</strong>}
  </div>
}

export function App({ openOnline }: { openOnline?: (() => void) | undefined }) {
  const { game, timeline, mode, difficulty, ready, theme, sound, confirmTouch, hintsUsed, storageError, notice } = useMatch()
  const serverOrigin = useServerOrigin()
  const [share, setShare] = useState<GameRecord | null>(null)
  const panel = useResultPanel(ready, !!game.outcome)
  const [recap, setRecap] = useState(false)
  const [review, setReview] = useState<ReviewStart | null>(null)
  function openReview(initialMove: number) { setReview({ record: timeline.record(), initialMove }) }
  const [dialog, setDialog] = useState<'setup' | 'settings' | null>(null)
  const [aim, setAim] = useState<Point | null>(null)
  const [coaching, setCoaching] = useState<{ game: GameState; result: SearchResult } | null>(null)
  const [requestingHint, setRequestingHint] = useState(false)
  const [round, setRound] = useState(0)
  const [engineLabel, setEngineLabel] = useState('')
  const [retry, setRetry] = useState(0)
  const [expandedView, setExpandedView] = useState(false)
  const [failedGame, setFailedGame] = useState<GameState | null>(null)
  const guide = useRef<AbortController | null>(null)
  const length = useRef(game.moves.length)
  const boardFrame = useRef<HTMLDivElement>(null)
  const active = game.turn
  const aiTurn = mode === 'ai' && active?.seat === 'second'
  const humanCanPlay = ready && active !== null && !aiTurn
  const placeEnabled = humanCanPlay && active?.stone !== null && dialog === null
  const visibleAim = aim && game.board.stoneAt(aim.row, aim.col) === 0 ? aim : null
  const result = coaching?.game === game ? coaching.result : null

  useEffect(() => {
    setAim(null)
    const pending = guide.current
    return () => pending?.abort()
  }, [game])

  useEffect(() => {
    if (ready && game.moves.length > length.current && sound) playStone(theme === 'goban')
    length.current = game.moves.length
  }, [game.moves.length, ready, theme, sound])

  useEffect(() => {
    if (!ready || !active || game.config.clock.kind === 'unlimited') return
    const check = () => {
      const at = timeFor(game)
      if (clockAt(game, active.seat, at) === 0) dispatch({ type: 'tick', at }, game)
    }
    check()
    const timer = window.setInterval(check, 100)
    return () => window.clearInterval(timer)
  }, [game, active, ready])

  useEffect(() => {
    if (!ready || !aiTurn || !active) return
    const controller = new AbortController()
    async function play(): Promise<void> {
      try {
        let engine = 'Bot cục bộ'
        const action = await playBotTurn(game, difficulty, async level => {
          const record = timeline.record()
          const neural = await neuralAction(game, record, level, controller.signal)
          if (!neural) return runSearch(record, level, controller.signal)
          engine = 'AlphaGomoku · CUDA'
          return { action: neural }
        })
        if (controller.signal.aborted) return
        if (!action) throw new Error('No AI action')
        if (dispatch({ ...action, actor: 'second', at: timeFor(game) }, game)) {
          setEngineLabel(engine)
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setFailedGame(game)
          tell(error instanceof CudaSearchError ? error.message : 'Máy chưa chọn được nước đi.')
        }
      }
    }
    void play()
    return () => controller.abort()
  }, [game, active, aiTurn, difficulty, ready, retry])

  function issue(action: Action): void {
    if (!humanCanPlay || !active) return
    if (sound) unlockAudio()
    guide.current?.abort()
    if (dispatch({ ...action, actor: active.seat, at: timeFor(game) }, game)) setAim(null)
  }

  function draw(accept: boolean): void {
    if (!humanCanPlay || !active) return
    const actor = accept && game.drawOffer ? opposite(game.drawOffer) : active.seat
    if (mode === 'ai' && !accept) {
      tell('Chỉ mời hòa trong chế độ hai người cùng máy.')
      return
    }
    const command: PlayerCommand = { type: accept ? 'accept-draw' : 'offer-draw', actor, at: timeFor(game) }
    dispatch(command, game)
  }

  function fullscreen(): void {
    if (expandedView) {
      setExpandedView(false)
    } else if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => tell('Không thoát được toàn màn hình.'))
    } else if (boardFrame.current?.requestFullscreen) {
      void boardFrame.current.requestFullscreen().catch(() => setExpandedView(true))
    } else {
      setExpandedView(true)
    }
  }

  useEffect(() => {
    const hotkey = (event: KeyboardEvent) => {
      if (!ready || document.querySelector('dialog[open]') || dialog || review || share || recap || panel.visible || event.repeat || (event.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName))) return
      if (event.key === 'Escape' && expandedView) {
        setExpandedView(false)
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        historyMove(event.shiftKey ? 'redo' : 'undo')
      } else if (!event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'f') {
        fullscreen()
      } else if (!event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'm') {
        toggleSound()
      }
    }
    window.addEventListener('keydown', hotkey)
    return () => window.removeEventListener('keydown', hotkey)
  }, [dialog, review, share, recap, panel.visible, expandedView, ready, sound])

  useEffect(() => {
    if (!expandedView) return
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = before }
  }, [expandedView])

  function toggleSound(): void {
    if (!sound) unlockAudio()
    preferences({ sound: !sound })
  }

  async function hint(): Promise<void> {
    if (!placeEnabled || mode !== 'ai' || requestingHint || hintsUsed >= 3) return
    guide.current?.abort()
    const controller = new AbortController()
    guide.current = controller
    setRequestingHint(true)
    try {
      const suggestion = await runSearch(timeline.record(), 'tactical', controller.signal)
      if (!suggestion.hints.length) { tell('Không tìm được ô gợi ý.'); return }
      if (useMatch.getState().game === game) {
        setCoaching({ game, result: suggestion })
        useHint(game)
      }
    } catch (error) {
      if (!controller.signal.aborted) tell(error instanceof CudaSearchError ? error.message : 'Không tải được gợi ý.')
    } finally {
      if (guide.current === controller) {
        guide.current = null
        setRequestingHint(false)
      }
    }
  }

  function newMatch(setup: MatchSetup): void {
    guide.current?.abort()
    if (sound) unlockAudio()
    start(setup)
    setRound((value) => value + 1)
    setDialog(null)
  }

  const moveRows = game.moves.slice().reverse()
  const { board } = game.config
  const labelFirst = mode === 'ai' ? t("Bạn") : t("Người chơi 1")
  const labelSecond = mode === 'ai' ? t("Máy ·") + ' ' + t(difficultyLabels[difficulty]) + (game.moves.length > 1 && engineLabel ? ' · ' + t(engineLabel) : '') : t("Người chơi 2")

  return <main className="app play-shell" data-theme={theme}>
    <PlayNav switchScreen={openOnline} settings={ready ? () => setDialog('settings') : undefined}
      account={!nativeApp || !!serverOrigin} />
    <div className="game-layout">
      <section className="board-stage" data-expanded-view={expandedView} ref={boardFrame} aria-label={t("Ván đang chơi")}>
        <div className="board-header">
          <div><h1>{t("Cờ Caro")}</h1><p>{t(ruleLabels[game.config.rules.kind])} <span>·</span> {board.kind === 'expanding' ? t("Bàn mở rộng") : board.size + ' × ' + board.size}</p></div>
          <button type="button" className="fullscreen-btn" onClick={fullscreen} aria-label={t("Toàn màn hình")} title={t("Toàn màn hình (F)")}>⛶</button>
        </div>
        <Player game={game} seat="second" label={labelSecond} className="mobile-player" />
        <BoardCanvas game={game} theme={theme} round={round} enabled={placeEnabled} confirmTouch={confirmTouch}
          aim={visibleAim} hints={result?.hints ?? []} heatmap={result?.heatmap ?? []} onAim={setAim}
          onMove={(point) => issue({ type: 'place', ...point })} />
        <Player game={game} seat="first" label={labelFirst} className="mobile-player" />
        {visibleAim && placeEnabled && <button className="primary confirm" type="button" onClick={() => issue({ type: 'place', ...visibleAim })}>
          {t('Đánh {cell}', { cell: positionName(visibleAim) })}
        </button>}
      </section>
      <aside className="match-panel">
        <div className="panel-main">
          <span className="mode-label">{mode === 'ai' ? (useCuda ? t("Đấu máy · CUDA") : t("Đấu máy")) : t("Hai người cùng máy")}</span>
          <div role="status"><h2>{ready ? matchText(game, mode) : t("Đang tải ván cờ")}</h2></div>
          <div className="desktop-players">
            <Player game={game} seat="first" label={labelFirst} className="" />
            <Player game={game} seat="second" label={labelSecond} className="" />
          </div>
          {humanCanPlay && active?.stone === null && <div className="opening-actions">
            <button type="button" onClick={() => issue({ type: 'choose-color', stone: 1 })}>{t("Chọn X")}</button>
            <button type="button" onClick={() => issue({ type: 'choose-color', stone: 2 })}>{t("Chọn O")}</button>
            {game.phase === 'second-choice' && <button type="button" onClick={() => issue({ type: 'extend-opening' })}>{t("Đặt thêm hai quân")}</button>}
          </div>}
          {failedGame === game && aiTurn && <button type="button" onClick={() => { setFailedGame(null); setRetry((value) => value + 1) }}>{t("Thử lại lượt máy")}</button>}
          {ready && game.phase === 'playing' && active?.stone && game.moves.length > 0 &&
            <button type="button" className="review-entry" onClick={() => setShare(timeline.record())}>{t("Tạo thử thách QR")}</button>}
          {game.outcome && <button className="result-trigger" type="button" onClick={panel.show}>{t('Xem kết quả')}</button>}
          {game.outcome && <button type="button" className="review-entry" onClick={() => setRecap(true)}>{t("Bản tin sau trận")}</button>}
          {game.outcome && game.moves.length > 0 && <button type="button" className="review-entry"
            onClick={() => openReview(suggestedMove(game, mode === 'ai' ? 'first' : undefined))}>{t("Phân tích AI")}</button>}
          <button type="button" className="primary new-match" disabled={!ready} onClick={() => setDialog('setup')}>{t("Ván mới")}</button>
          <div className="actions">
            <button type="button" disabled={!ready || !timeline.index} onClick={() => historyMove('undo')}>{t("Đi lại")}</button>
            <button type="button" disabled={!ready || timeline.index === timeline.length} onClick={() => historyMove('redo')}>{t("Tiến tới")}</button>
            {mode === 'ai'
              ? <button type="button" disabled={!placeEnabled || hintsUsed >= 3 || requestingHint} onClick={() => void hint()}>{requestingHint ? t("Đang tìm…") : t('Gợi ý ({n})', { n: 3 - hintsUsed })}</button>
              : <button type="button" disabled={!humanCanPlay || game.phase !== 'playing'} onClick={() => draw(game.drawOffer !== null)}>{game.drawOffer ? t("Chấp nhận hòa") : t("Mời hòa")}</button>}
          </div>
          {(notice || storageError) && <p className="notice" role="alert">{t(notice || 'Trình duyệt chưa lưu được ván trên thiết bị.')}</p>}
        </div>
        <MistakeBook />
        <section className="history-box" aria-label={t("Lịch sử nước đi")}>
          <div className="history-title"><h2>{t("Nước đi")}</h2><span>{game.moves.length}</span></div>
          {moveRows.length === 0 ? <p>{t("Chưa có nước đi")}</p> : <ol>
            {moveRows.map((entry) => <li key={entry.moveIndex}><span>{entry.moveIndex}</span>
              <span className={entry.player === 1 ? 'x-ink' : 'o-ink'}>{entry.player === 1 ? '×' : '○'}</span>
              {game.outcome ? <button type="button" className="review-history" aria-label={t('Phân tích nước {n} tại {cell}', { n: entry.moveIndex, cell: positionName(entry) })}
                onClick={() => openReview(entry.moveIndex)}>{positionName(entry)}</button> : <strong>{positionName(entry)}</strong>}</li>)}
          </ol>}
        </section>
      </aside>
    </div>
    {share && <ChallengeShare record={share} close={() => setShare(null)} />}
    {game.outcome && panel.visible && !dialog && !share && !review && !recap &&
      <ResultPanel panel={panel} game={game} title={matchText(game, mode, false)} sound={sound}
        startedAt={timeline.record().startedAt}
        kind={game.outcome.kind === 'draw' ? 'draw' : mode === 'ai' && game.outcome.winner === 'second' ? 'lost' : 'won'}
        reason={game.outcome.reason}
        secondary={<button type="button" onClick={() => { panel.close(); setRecap(true) }}>{t('Bản tin sau trận')}</button>}>
        <button type="button" className="primary" onClick={() => newMatch({ config: game.config, mode, difficulty })}>
          {t('Chơi lại')}
        </button>
        {game.moves.length > 0 && <button type="button" onClick={() => {
          panel.close()
          openReview(suggestedMove(game, mode === 'ai' ? 'first' : undefined))
        }}>{t('Phân tích AI')}</button>}
        {game.outcome.reason === 'five' && <TurnTablesEntry renderShare={prefix => <TurnShare prefix={prefix} />} record={timeline.record()} />}
      </ResultPanel>}
    {recap && <MatchRecap game={game} theme={theme} result={matchText(game, mode)} close={() => setRecap(false)} />}
    {review && <PostgameReview {...review} seat={mode === 'ai' ? 'first' : 'both'} difficulty={mode === 'ai' ? difficulty : 'tactical'} close={() => setReview(null)} />}
    {dialog === 'setup' && <SetupDialog current={{ config: game.config, mode, difficulty }} close={() => setDialog(null)} accept={newMatch} />}
    {dialog === 'settings' && <SettingsDialog close={() => setDialog(null)} />}
  </main>
}
