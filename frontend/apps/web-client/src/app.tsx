import { useEffect, useRef, useState } from 'react'
import { clockAt } from '@caro/game-core'
import type { GameState, Point } from '@caro/game-core'
import type { GameCommand, Seat, Stone } from '@caro/shared-types'
import type { AiAction, SearchResult } from '@caro/ai-engine'
import { aiResponseSchema } from '@caro/ai-engine/protocol'
import type { AiRequest } from '@caro/ai-engine/protocol'
import { runAiInWorker } from '@caro/ai-engine/worker-client'
import { positionName } from '@caro/ui-kit'
import { BoardCanvas } from './board-canvas'
import { SettingsDialog, SetupDialog, difficultyLabels, ruleLabels } from './dialogs'
import { playStone, unlockAudio } from './audio'
import { dispatch, historyMove, preferences, start, tell, useHint, useMatch } from './model'
import type { MatchSetup, Mode } from './model'

type PlayerCommand = Exclude<GameCommand, { type: 'tick' }>
type Action = AiAction | { type: 'extend-opening' }
const opposite = (seat: Seat): Seat => seat === 'first' ? 'second' : 'first'
const timeFor = (game: GameState): number => Math.max(Date.now(), game.lastEventAt)
const useCuda = document.documentElement.dataset.caroCompute === 'cuda'

class CudaSearchError extends Error {}

async function runSearch(game: GameState, difficulty: MatchSetup['difficulty'], signal: AbortSignal): Promise<SearchResult> {
  const current = useMatch.getState()
  if (current.game !== game) throw new DOMException('Stale position', 'AbortError')
  const request: AiRequest = { requestId: String(performance.now()), record: current.timeline.record(), difficulty }
  if (useCuda) {
    const controller = new AbortController()
    const cancel = () => controller.abort()
    if (signal.aborted) cancel()
    else signal.addEventListener('abort', cancel, { once: true })
    const timer = window.setTimeout(cancel, 12_000)
    try {
      const response = await fetch('./__caro/cuda', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
        signal: controller.signal,
      })
      if (response.status === 422) throw new CudaSearchError('Bàn cờ vượt giới hạn của chế độ CUDA.')
      if (!response.ok) throw new Error('CUDA request failed')
      const parsed = aiResponseSchema.parse(await response.json() as unknown)
      if (parsed.type !== 'result' || parsed.requestId !== request.requestId
          || (parsed.result.action?.type === 'place' && (parsed.result.source !== 'cuda' || parsed.result.gpuMs === undefined))) {
        throw new Error('CUDA result was not confirmed')
      }
      return parsed.result
    } catch (error) {
      if (signal.aborted || error instanceof CudaSearchError) throw error
      throw new CudaSearchError('CUDA chưa phản hồi. Kiểm tra máy chủ cục bộ rồi thử lại.')
    } finally {
      window.clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
    }
  }
  const worker = new Worker(new URL('./caro-ai.worker.ts', import.meta.url), { type: 'module' })
  return runAiInWorker(worker, request, signal)
}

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
  const { game, timeline, mode, difficulty, ready, theme, sound, confirmTouch, hintsUsed, storageError, notice } = useMatch()
  const [dialog, setDialog] = useState<'setup' | 'settings' | null>(null)
  const [aim, setAim] = useState<Point | null>(null)
  const [coaching, setCoaching] = useState<{ game: GameState; result: SearchResult } | null>(null)
  const [requestingHint, setRequestingHint] = useState(false)
  const [round, setRound] = useState(0)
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
        const suggestion = await runSearch(game, difficulty, controller.signal)
        if (!suggestion.action) throw new Error('No AI action')
        dispatch({ ...suggestion.action, actor: 'second', at: timeFor(game) }, game)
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
      if (!ready || dialog || event.repeat || (event.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName))) return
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
  }, [dialog, expandedView, ready, sound])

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
      const suggestion = await runSearch(game, 'tactical', controller.signal)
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
  const labelSecond = mode === 'ai' ? 'Máy · ' + difficultyLabels[difficulty] : 'Người chơi 2'

  return <main className="app" data-theme={theme}>
    <header className="site-bar">
      <a className="brand" href="./" aria-label="Caro Omni"><span aria-hidden="true">⌗</span>Caro <b>Omni</b></a>
      <div className="bar-controls">
        {openOnline && <button type="button" onClick={openOnline}>Chơi online</button>}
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
              <strong>{positionName(entry)}</strong></li>)}
          </ol>}
        </section>
      </aside>
    </div>
    {dialog === 'setup' && <SetupDialog current={{ config: game.config, mode, difficulty }} close={() => setDialog(null)} accept={newMatch} />}
    {dialog === 'settings' && <SettingsDialog theme={theme} sound={sound} confirmTouch={confirmTouch} close={() => setDialog(null)}
      update={(value) => { if (value.sound) unlockAudio(); preferences(value) }} />}
  </main>
}
