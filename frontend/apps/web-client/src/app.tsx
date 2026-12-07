import { useEffect, useRef, useState } from 'react'
import { clockAt } from '@caro/game-core'
import type { GameState, Point } from '@caro/game-core'
import type { GameCommand, Seat, Stone } from '@caro/shared-types'
import { playBotTurn } from '@caro/ai-engine'
import type { AiAction, SearchResult } from '@caro/ai-engine'
import { CudaSearchError, neuralAction, runSearch, useCuda } from './bot'
import { PostgameReview, suggestedMove } from './postgame-review'
import type { ReviewStart } from './postgame-review'
import { positionName } from '@caro/ui-kit'
import { ChallengeShare } from './challenge'
import { MatchRecap } from './match-recap'
import type { GameRecord } from '@caro/shared-types'
import { BoardCanvas } from './board-canvas'
import { useLanLink } from './lan-link'
import { WifiLink } from './site-links'
import { SettingsDialog, SetupDialog, difficultyLabels, ruleLabels } from './dialogs'
import { playStone, unlockAudio } from './audio'
import { dispatch, historyMove, preferences, start, tell, useHint, useMatch } from './model'
import type { MatchSetup, Mode } from './model'

type PlayerCommand = Exclude<GameCommand, { type: 'tick' }>
type Action = AiAction | { type: 'extend-opening' }
const opposite = (seat: Seat): Seat => seat === 'first' ? 'second' : 'first'
const timeFor = (game: GameState): number => Math.max(Date.now(), game.lastEventAt)
function stoneOf(game: GameState, seat: Seat): Stone | null {
  return game.firstStone === null ? null : seat === 'first' ? game.firstStone : game.firstStone === 1 ? 2 : 1
}

function matchText(game: GameState, mode: Mode): string {
  const result = game.outcome
  const turn = game.turn
  if (result?.kind === 'draw') return 'Ván hòa'
  if (result?.kind === 'win') {
    const winnerStone = stoneOf(game, result.winner)
    const winner = mode === 'ai' ? (result.winner === 'first' ? 'Bạn thắng' : 'Máy thắng')
      : winnerStone === null ? (result.winner === 'first' ? 'Người chơi 1 thắng' : 'Người chơi 2 thắng')
        : (winnerStone === 2 ? 'Quân O thắng' : 'Quân X thắng')
    return result.reason === 'timeout' ? winner + ' do hết giờ' : winner
  }
  if (turn?.stone === null) return 'Chọn màu quân'
  if (mode === 'ai') return turn?.seat === 'second' ? 'Máy đang suy nghĩ' : 'Đến lượt bạn'
  return turn?.stone === 2 ? 'Đến lượt quân O' : 'Đến lượt quân X'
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
  const milliseconds = clockAt(game, seat, now)
  const seconds = Math.ceil((milliseconds ?? 0) / 1000)
  return <div className={'player ' + className + (game.turn?.seat === seat ? ' active' : '')}>
    <span className={'stone-token ' + (stone === 2 ? 'o' : 'x')} aria-hidden="true">{stone === 1 ? '×' : stone === 2 ? '○' : '·'}</span>
    <strong>{label}</strong>
    {milliseconds !== null && <strong className="clock" aria-label="Thời gian còn lại">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</strong>}
  </div>
}

export function App({ openOnline }: { openOnline?: (() => void) | undefined }) {
  const { lan, lanUrl } = useLanLink()
  const wifiHref = lan ? '?lan=1' : lanUrl
  const { game, timeline, mode, difficulty, ready, theme, sound, confirmTouch, hintsUsed, storageError, notice } = useMatch()
  const [share, setShare] = useState<GameRecord | null>(null)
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
      if (!ready || dialog || review || share || recap || event.repeat || (event.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName))) return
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
  }, [dialog, review, share, recap, expandedView, ready, sound])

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
  const labelFirst = mode === 'ai' ? 'Bạn' : 'Người chơi 1'
  const labelSecond = mode === 'ai' ? 'Máy · ' + difficultyLabels[difficulty] + (game.moves.length > 1 && engineLabel ? ' · ' + engineLabel : '') : 'Người chơi 2'

  return <main className="app" data-theme={theme}>
    <header className="site-bar">
      <a className="brand" href="./" aria-label="Caro Omni"><span aria-hidden="true">⌗</span>Caro <b>Omni</b></a>
      <div className="bar-controls">
        {openOnline && <button type="button" onClick={openOnline}>Chơi online</button>}
        {openOnline && wifiHref && <WifiLink href={wifiHref} />}
        {openOnline && <a className="bar-link" href="?account=1">Tài khoản</a>}
        <button type="button" disabled={!ready} onClick={toggleSound} aria-pressed={sound} aria-label={sound ? 'Tắt tiếng' : 'Bật tiếng'}>{sound ? 'Âm thanh bật' : 'Âm thanh tắt'}</button>
        <button type="button" disabled={!ready} onClick={() => setDialog('settings')}>Cài đặt</button>
      </div>
    </header>
    <div className="game-layout">
      <section className="board-stage" data-expanded-view={expandedView} ref={boardFrame} aria-label="Ván đang chơi">
        <div className="board-header">
          <div><h1>Cờ Caro</h1><p>{ruleLabels[game.config.rules.kind]} <span>·</span> {board.kind === 'expanding' ? 'Bàn mở rộng' : board.size + ' × ' + board.size}</p></div>
          <button type="button" className="fullscreen-btn" onClick={fullscreen} aria-label="Toàn màn hình" title="Toàn màn hình (F)">⛶</button>
        </div>
        <Player game={game} seat="second" label={labelSecond} className="mobile-player" />
        <BoardCanvas game={game} theme={theme} round={round} enabled={placeEnabled} confirmTouch={confirmTouch}
          aim={visibleAim} hints={result?.hints ?? []} heatmap={result?.heatmap ?? []} onAim={setAim}
          onMove={(point) => issue({ type: 'place', ...point })} />
        <Player game={game} seat="first" label={labelFirst} className="mobile-player" />
        {visibleAim && placeEnabled && <button className="primary confirm" type="button" onClick={() => issue({ type: 'place', ...visibleAim })}>
          Đánh {positionName(visibleAim)}
        </button>}
      </section>
      <aside className="match-panel">
        <div className="panel-main">
          <span className="mode-label">{mode === 'ai' ? (useCuda ? 'Đấu máy · CUDA' : 'Đấu máy') : 'Hai người cùng máy'}</span>
          <div role="status"><h2>{ready ? matchText(game, mode) : 'Đang tải ván cờ'}</h2></div>
          <div className="desktop-players">
            <Player game={game} seat="first" label={labelFirst} className="" />
            <Player game={game} seat="second" label={labelSecond} className="" />
          </div>
          {humanCanPlay && active?.stone === null && <div className="opening-actions">
            <button type="button" onClick={() => issue({ type: 'choose-color', stone: 1 })}>Chọn X</button>
            <button type="button" onClick={() => issue({ type: 'choose-color', stone: 2 })}>Chọn O</button>
            {game.phase === 'second-choice' && <button type="button" onClick={() => issue({ type: 'extend-opening' })}>Đặt thêm hai quân</button>}
          </div>}
          {failedGame === game && aiTurn && <button type="button" onClick={() => { setFailedGame(null); setRetry((value) => value + 1) }}>Thử lại lượt máy</button>}
          {ready && game.phase === 'playing' && active?.stone && game.moves.length > 0 &&
            <button type="button" className="review-entry" onClick={() => setShare(timeline.record())}>Tạo thử thách QR</button>}
          {game.outcome && <button type="button" className="review-entry" onClick={() => setRecap(true)}>Bản tin sau trận</button>}
          {game.outcome && game.moves.length > 0 && <button type="button" className="review-entry"
            onClick={() => openReview(suggestedMove(game, mode === 'ai' ? 'first' : undefined))}>Nếu đi ô khác thì sao?</button>}
          <button type="button" className="primary new-match" disabled={!ready} onClick={() => setDialog('setup')}>Ván mới</button>
          <div className="actions">
            <button type="button" disabled={!ready || !timeline.index} onClick={() => historyMove('undo')}>Đi lại</button>
            <button type="button" disabled={!ready || timeline.index === timeline.length} onClick={() => historyMove('redo')}>Tiến tới</button>
            {mode === 'ai'
              ? <button type="button" disabled={!placeEnabled || hintsUsed >= 3 || requestingHint} onClick={() => void hint()}>{requestingHint ? 'Đang tìm…' : 'Gợi ý (' + (3 - hintsUsed) + ')'}</button>
              : <button type="button" disabled={!humanCanPlay || game.phase !== 'playing'} onClick={() => draw(game.drawOffer !== null)}>{game.drawOffer ? 'Chấp nhận hòa' : 'Mời hòa'}</button>}
          </div>
          {(notice || storageError) && <p className="notice" role="alert">{notice || 'Trình duyệt chưa lưu được ván trên thiết bị.'}</p>}
        </div>
        <section className="history-box" aria-label="Lịch sử nước đi">
          <div className="history-title"><h2>Nước đi</h2><span>{game.moves.length}</span></div>
          {moveRows.length === 0 ? <p>Chưa có nước đi</p> : <ol>
            {moveRows.map((entry) => <li key={entry.moveIndex}><span>{entry.moveIndex}</span>
              <span className={entry.player === 1 ? 'x-ink' : 'o-ink'}>{entry.player === 1 ? '×' : '○'}</span>
              {game.outcome ? <button type="button" className="review-history" aria-label={'Phân tích nước ' + entry.moveIndex + ' tại ' + positionName(entry)}
                onClick={() => openReview(entry.moveIndex)}>{positionName(entry)}</button> : <strong>{positionName(entry)}</strong>}</li>)}
          </ol>}
        </section>
      </aside>
    </div>
    {share && <ChallengeShare record={share} close={() => setShare(null)} />}
    {recap && <MatchRecap game={game} theme={theme} result={matchText(game, mode)} close={() => setRecap(false)} />}
    {review && <PostgameReview {...review} difficulty={mode === 'ai' ? difficulty : 'tactical'} close={() => setReview(null)} />}
    {dialog === 'setup' && <SetupDialog current={{ config: game.config, mode, difficulty }} close={() => setDialog(null)} accept={newMatch} />}
    {dialog === 'settings' && <SettingsDialog theme={theme} sound={sound} confirmTouch={confirmTouch} close={() => setDialog(null)}
      update={(value) => { if (value.sound) unlockAudio(); preferences(value) }} />}
  </main>
}
