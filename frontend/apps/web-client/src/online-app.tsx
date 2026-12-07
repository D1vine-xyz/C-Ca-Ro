import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { GameState, Point } from '@caro/game-core'
import { useLanLink } from './lan-link'
import { WifiLink } from './site-links'
import { ChallengeShare } from './challenge'
import { MatchRecap } from './match-recap'
import type { GameRecord, Seat, Stone } from '@caro/shared-types'
import { leaderboardSchema, onlineConfigSchema, roomCodeSchema } from '@caro/shared-types/online'
import type { ChatInput, Guest, MoveIntent, OnlineCommand, RoomSnapshot } from '@caro/shared-types/online'
import { positionName } from '@caro/ui-kit'
import { PostgameReview, suggestedMove } from './postgame-review'
import type { ReviewStart } from './postgame-review'
import { BoardCanvas } from './board-canvas'
import { useMatch } from './model'
import { ruleLabels } from './dialogs'
import { useOnline } from './online-connection'
import { playStone, unlockAudio } from './audio'

const emptyHints = [] as const
const emotes = { wave: '👋 Chào', nice: '👏 Hay lắm', thanks: '🙏 Cảm ơn', gg: '🤝 Trận hay' } as const
const ranks = [[1800, 'Đại kiện tướng'], [1600, 'Kim cương'], [1450, 'Bạch kim'], [1250, 'Vàng'], [1050, 'Bạc'], [-Infinity, 'Đồng']] as const

const seatStone = (game: GameState, seat: Seat): Stone | null =>
  game.firstStone === null ? null : seat === 'first' ? game.firstStone : game.firstStone === 1 ? 2 : 1

function invitation(code: string): string {
  const url = new URL('./', location.href)
  url.searchParams.set('room', code)
  return url.href
}

function parseInvitation(value: string): string | null {
  const normalized = value.trim()
  const direct = roomCodeSchema.safeParse(normalized)
  if (direct.success) return direct.data
  try {
    const parsed = roomCodeSchema.safeParse(new URL(normalized).searchParams.get('room'))
    return parsed.success ? parsed.data : null
  } catch { return null }
}

type Send = (command: OnlineCommand) => Promise<boolean>

function LobbyView({ profile, queued, busy, connected, send, tell }: {
  profile: Guest | undefined; queued: boolean; busy: boolean; connected: boolean; send: Send; tell: (notice: string) => void;
}) {
  const [leaders, setLeaders] = useState<readonly Guest[] | null>(null)
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get('room') ?? '')
  const disabled = busy || !connected
  const title = ranks.find(([rating]) => (profile?.eloRating ?? 1200) >= rating)?.[1]
  useEffect(() => {
    if (!connected) return
    const controller = new AbortController()
    void fetch('/api/caro/leaderboard', { signal: controller.signal })
      .then(async (response) => response.ok ? leaderboardSchema.parse(await response.json() as unknown) : null)
      .then(setLeaders)
      .catch(() => {})
    return () => controller.abort()
  }, [connected, profile?.eloRating])

  function create(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const rule = String(data.get('rule'))
    const timer = data.get('timer')
    const config = onlineConfigSchema.safeParse({
      board: { kind: 'fixed', size: Number(data.get('size')) },
      rules: rule === 'caro-vietnamese' ? { kind: rule, overline: false, edgeBlocks: false } : { kind: rule },
      clock: timer === 'none' ? { kind: 'unlimited' } : timer === 'turn'
        ? { kind: 'per-turn', durationMs: 30_000, onTimeout: 'lose' }
        : { kind: 'fischer', initialMs: 300_000, incrementMs: 3000 },
    })
    if (!config.success) { tell('Cấu hình phòng chưa hợp lệ.'); return }
    void send({ type: 'create', config: config.data, password: String(data.get('password') ?? ''), spectators: data.has('spectators') })
  }

  function join(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    const room = parseInvitation(code)
    if (!room) { tell('Nhập mã phòng sáu ký tự hoặc dán liên kết mời.'); return }
    const data = new FormData(event.currentTarget)
    const role = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'spectator' ? 'spectator' : 'player'
    void send({ type: 'join', code: room, password: String(data.get('password') ?? ''), role })
  }

  return <div className="online-lobby">
    <section className="online-heading">
      <div><h1>Chơi online</h1><p>Chơi với bạn bằng mã phòng hoặc tìm đối thủ theo Elo.</p></div>
      {profile && <div className="online-profile"><span>{profile.username}</span><strong>{profile.eloRating} Elo · {title}</strong></div>}
    </section>
    <div className="online-cards">
      <section className="online-card" aria-labelledby="create-room-label">
        <h2 id="create-room-label">Tạo phòng riêng</h2>
        <form className="form-stack" onSubmit={create}>
          <div className="form-pair">
            <label>Luật<select name="rule" defaultValue="caro-vietnamese">
              {Object.entries(ruleLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            <label>Bàn cờ<select name="size" defaultValue="15">{[15, 19, 20].map((value) => <option key={value} value={value}>{value} × {value}</option>)}</select></label>
          </div>
          <label>Đồng hồ<select name="timer" defaultValue="fischer">
            <option value="fischer">5 phút + 3 giây</option><option value="turn">30 giây mỗi lượt</option><option value="none">Không giới hạn</option>
          </select></label>
          <label>Mật khẩu phòng<input name="password" type="password" maxLength={64} placeholder="Không bắt buộc" autoComplete="off" /></label>
          <div className="check-list"><label><input type="checkbox" name="spectators" defaultChecked /> Cho khán giả xem</label></div>
          <button className="primary" type="submit" disabled={disabled}>Tạo phòng</button>
        </form>
      </section>
      <section className="online-card" aria-labelledby="join-room-label">
        <h2 id="join-room-label">Vào phòng</h2>
        <form className="form-stack" onSubmit={join}>
          <label>Mã phòng hoặc liên kết<input value={code} maxLength={512} onChange={(event) => setCode(event.target.value)}
            placeholder="VD A7K2M9" autoCapitalize="characters" spellCheck={false} required /></label>
          <label>Mật khẩu phòng<input name="password" type="password" maxLength={64} placeholder="Nếu có" autoComplete="off" /></label>
          <button className="primary" type="submit" disabled={disabled}>Vào chơi</button>
          <button type="submit" value="spectator" disabled={disabled}>Xem với tư cách khán giả</button>
        </form>
      </section>
      <section className="online-card ranked" aria-labelledby="ranked-label">
        <h2 id="ranked-label">Ghép trận xếp hạng</h2>
        <p>Caro Việt Nam · 15 × 15 · 5 phút + 3 giây</p>
        <button className="primary" type="button" disabled={disabled} onClick={() => void send({ type: 'queue', enabled: !queued })}>
          {queued ? 'Hủy tìm trận' : 'Tìm trận'}
        </button>
        {queued && <p role="status">Đang tìm đối thủ…</p>}
        <h3>Bảng xếp hạng Elo</h3>
        {leaders?.length ? <ol className="leaderboard">{leaders.map((guest, index) =>
          <li key={guest.id}><span>{index + 1}</span><strong>{guest.username}</strong><span>{guest.eloRating}</span></li>)}</ol>
          : <p>{leaders ? 'Chưa có ván xếp hạng hoàn tất.' : 'Đang tải bảng xếp hạng…'}</p>}
      </section>
    </div>
  </div>
}

function timeText(ms: number): string {
  const seconds = Math.ceil(ms / 1000)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

function useElapsed(received: number, ticking: boolean): number {
  const [time, setTime] = useState(performance.now())
  useEffect(() => {
    if (!ticking) return
    setTime(performance.now())
    const id = window.setInterval(() => setTime(performance.now()), 125)
    return () => window.clearInterval(id)
  }, [ticking, received])
  return ticking ? Math.max(0, time - received) : 0
}

function RoomPlayer({ room, game, seat, elapsed, mobile = false }: {
  room: RoomSnapshot; game: GameState; seat: Seat; elapsed: number; mobile?: boolean;
}) {
  const player = room.players[seat]
  const stone = seatStone(game, seat)
  const current = room.status === 'playing' && game.turn?.seat === seat
  const ms = room.remaining[seat]
  return <div className={`player${mobile ? ' mobile-player' : ''}${current ? ' active' : ''}`}>
    <span className={`stone-token ${stone === 2 ? 'o' : 'x'}`} aria-hidden="true">{stone === 2 ? '○' : stone === 1 ? '×' : '·'}</span>
    <div className="online-seat">
      <strong>{player?.profile.username ?? 'Chờ người chơi'}</strong>
      {player && <span>{player.profile.eloRating} Elo{room.role === seat ? ' · Bạn' : ''}{!player.connected ? ' · Mất kết nối' : ''}</span>}
    </div>
    {ms !== null && <strong className="clock" aria-label="Thời gian còn lại">{timeText(Math.max(0, ms - (current ? elapsed : 0)))}</strong>}
  </div>
}

function statusText(room: RoomSnapshot, game: GameState): string {
  if (room.status === 'waiting') return 'Chờ người thứ hai'
  if (room.status === 'paused') return 'Chờ kết nối lại'
  if (room.result) {
    const { winner, reason } = room.result
    if (reason === 'abandoned') return 'Ván đã hủy'
    if (winner === null) return 'Ván hòa'
    if (room.role !== 'spectator') return winner === room.role ? 'Bạn thắng' : 'Đối thủ thắng'
    return (room.players[winner]?.profile.username ?? 'Người chơi') + ' thắng'
  }
  if (game.turn?.stone === null) return game.turn.seat === room.role ? 'Đến lượt bạn chọn màu' : 'Đang chọn màu'
  return game.turn?.seat === room.role ? 'Đến lượt bạn' : 'Đến lượt ' + (game.turn?.stone === 2 ? 'O' : 'X')
}

function Invite({ code, waiting, lan, tell }: { code: string; waiting: boolean; lan: boolean; tell: (message: string) => void }) {
  const [expanded, setExpanded] = useState<boolean | null>(null)
  const show = expanded ?? waiting
  const codeInput = useRef<HTMLInputElement>(null)
  const linkInput = useRef<HTMLInputElement>(null)
  const [qr, setQr] = useState('')
  const [failed, setFailed] = useState(false)
  const url = invitation(code)
  useEffect(() => {
    if (!show) return
    let current = true
    void import('qrcode').then(({ toDataURL }) => toDataURL(url, { margin: 4, width: 192 }))
      .then((data) => { if (current) { setQr(data); setFailed(false) } })
      .catch(() => { if (current) setFailed(true) })
    return () => { current = false }
  }, [show, url])
  async function copy(input: HTMLInputElement | null, label: string): Promise<void> {
    if (!input) return
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(input.value)
      else {
        input.focus()
        input.select()
        if (!document.execCommand('copy')) throw new Error('Manual copy required')
      }
      tell('Đã sao chép ' + label + '.')
    } catch {
      input.focus()
      input.select()
      tell('Đã chọn ' + label + '. Hãy dùng lệnh Sao chép trên thiết bị.')
    }
  }
  return <div className="online-invite">
    {show ? <h3>Mời bạn vào phòng</h3> : <span>Mã phòng <strong aria-label="Mã phòng">{code}</strong></span>}
    <button type="button" onClick={() => setExpanded(!show)} aria-expanded={show}>{show ? 'Thu gọn lời mời' : 'Mời bạn vào phòng'}</button>
    {show && <div className="invite-detail">
      {lan && <p>Kết nối hai thiết bị vào cùng Wi-Fi. Bạn có thể gửi link hoặc cho bạn chơi quét mã QR.</p>}
      <label>Liên kết mời<input ref={linkInput} value={url} readOnly onFocus={(event) => event.currentTarget.select()} /></label>
      <button type="button" onClick={() => void copy(linkInput.current, 'liên kết')}>Sao chép liên kết</button>
      {lan && <p>Để vào bằng mã, mở <a href="?lan=1">{new URL('?lan=1', url).href}</a> trên thiết bị thứ hai rồi nhập mã phòng.</p>}
      <label>Mã phòng<input ref={codeInput} value={code} readOnly onFocus={(event) => event.currentTarget.select()} /></label>
      <button type="button" onClick={() => void copy(codeInput.current, 'mã phòng')}>Sao chép mã phòng</button>
      {qr && <img src={qr} width={192} height={192} alt="Mã QR mời vào phòng" />}
      {failed && <p>Không tạo được mã QR.</p>}
    </div>}
  </div>
}

function Chat({ room, opponent, disabled, send }: { room: RoomSnapshot; opponent: Guest; disabled: boolean; send: Send }) {
  const [text, setText] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const last = room.chat.at(-1)?.id
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight }, [last])
  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (disabled || !text.trim()) return
    const message: ChatInput = { kind: 'text', text: text.trim() }
    void send({ type: 'chat', message }).then((ok) => { if (ok) setText(draft => draft === text ? '' : draft) })
  }
  return <section className="history-box online-chat" aria-label="Chat riêng">
    <h2>Chat với {opponent.username}</h2>
    <div role="log" className="chat-log" aria-label="Tin nhắn trong phòng" ref={log}>
      {room.chat.length ? room.chat.map(({ id, sender, message }) =>
        <p className="chat-message" data-own={sender !== opponent.username} key={id}>
          <strong>{sender === opponent.username ? sender : 'Bạn'}</strong>
          {message.kind === 'text' ? message.text : emotes[message.emote]}
        </p>)
        : <p>Chưa có tin nhắn.</p>}
    </div>
    <div className="chat-emotes">{Object.entries(emotes).map(([key, label]) =>
      <button type="button" key={key} disabled={disabled} onClick={() => void send({
        type: 'chat', message: { kind: 'emote', emote: key as keyof typeof emotes },
      })}>{label}</button>)}</div>
    <form onSubmit={submit} className="chat-form">
      <input aria-label="Tin nhắn" placeholder="Nhắn cho đối thủ…" maxLength={200} value={text} onChange={(event) => setText(event.target.value)} />
      <button type="submit" disabled={disabled || !text.trim()}>Gửi</button>
    </form>
  </section>
}

function MatchView({ room, game, received, connected, busy, send, tell, lan }: {
  lan: boolean;
  room: RoomSnapshot; game: GameState; received: number; connected: boolean; busy: boolean; send: Send; tell: (message: string) => void;
}) {
  const { theme, confirmTouch, sound } = useMatch()
  const opponent = room.role === 'first' ? room.players.second : room.role === 'second' ? room.players.first : null
  const [share, setShare] = useState<GameRecord | null>(null)
  const [recap, setRecap] = useState(false)
  const [review, setReview] = useState<ReviewStart | null>(null)
  const [aim, setAim] = useState<Point | null>(null)
  const running = connected && (room.status === 'paused' || (room.status === 'playing' && game.config.clock.kind !== 'unlimited'))
  const elapsed = useElapsed(received, running)
  const active = game.turn
  const yourTurn = room.status === 'playing' && active?.seat === room.role
  const enabled = connected && !busy && yourTurn
  const canPlace = enabled && active?.stone !== null
  const canGuess = connected && !busy && room.status === 'playing' && room.role === 'spectator' && !!active?.stone && !room.guess
  const voteMarkers = room.guessResult?.votes.map(vote => ({...vote, label: String(vote.count)}))
  function pick(point: Point): void {
    if (canGuess) {
      setAim(null)
      void send({type: 'guess', roomId: room.roomId, position: room.record.commands.length, cell: point})
    } else if (canPlace) move({type: 'place', ...point})
  }
  const outcome = room.result
  const newest = game.moves.at(-1)
  useEffect(() => { setAim(null) }, [game, connected])

  function move(intent: MoveIntent): void {
    if (!connected || busy || room.role === 'spectator') return
    if (sound) unlockAudio()
    void send({ type: 'move', roomId: room.roomId, seqId: room.seq + 1, position: room.record.commands.length, intent }).then((ok) => {
      if (ok && intent.type === 'place' && sound) playStone(theme === 'goban')
    })
  }
  function leave(): void {
    if (room.role !== 'spectator' && (room.status === 'playing' || room.status === 'paused')
        && !window.confirm('Rời phòng lúc này sẽ xử thua. Rời phòng?')) return
    void send({ type: 'leave' })
  }

  return <div className="game-layout online-match">
    <section className="board-stage" aria-label="Bàn cờ online">
      <div className="board-header"><div><h1>Cờ Caro</h1><p>{ruleLabels[game.config.rules.kind]} · {room.mode === 'ranked' ? 'Xếp hạng' : 'Phòng riêng'}{room.role === 'spectator' ? ' · Đang xem' : ''}</p></div></div>
      <RoomPlayer room={room} game={game} seat={room.role === 'second' ? 'first' : 'second'} elapsed={elapsed} mobile />
      <BoardCanvas game={game} round={0} theme={theme} enabled={canPlace || canGuess} confirmTouch={confirmTouch}
        aim={aim} hints={emptyHints} heatmap={emptyHints} markers={voteMarkers} onAim={setAim} onMove={pick} />
      <RoomPlayer room={room} game={game} seat={room.role === 'second' ? 'second' : 'first'} elapsed={elapsed} mobile />
      {aim && (canPlace || canGuess) && <button type="button" className="primary confirm" onClick={() => pick(aim)}>{canGuess ? 'Đoán ' : 'Đánh '}{positionName(aim)}</button>}
    </section>
    <aside className="match-panel">
      <div className="panel-main">
        <Invite code={room.code} waiting={room.status === 'waiting'} lan={lan} tell={tell} />
        <div role="status"><h2>{statusText(room, game)}</h2></div>
        {room.reconnectUntil !== null && <p className="resume-info">Còn {Math.ceil(Math.max(0, room.reconnectUntil - room.serverAt - elapsed) / 1000)} giây</p>}
        {outcome && (outcome.reason === 'disconnect' || outcome.reason === 'resign' || outcome.reason === 'timeout') &&
          <p className="resume-info">{outcome.reason === 'disconnect' ? 'Hết thời gian kết nối lại' : outcome.reason === 'resign' ? 'Một bên rời trận' : 'Hết giờ'}</p>}
        <div className="desktop-players">
          <RoomPlayer room={room} game={game} seat="first" elapsed={elapsed} />
          <RoomPlayer room={room} game={game} seat="second" elapsed={elapsed} />
        </div>
        <p className="spectator-count">{room.spectators} đang xem{newest ? ' · Nước cuối ' + positionName(newest) : ''}</p>
        {enabled && active?.stone === null && <div className="opening-actions">
          <button type="button" onClick={() => move({ type: 'choose-color', stone: 1 })}>Chọn X</button>
          <button type="button" onClick={() => move({ type: 'choose-color', stone: 2 })}>Chọn O</button>
          {game.phase === 'second-choice' && <button type="button" onClick={() => move({ type: 'extend-opening' })}>Đặt thêm hai quân</button>}
        </div>}
        {canGuess && <p>Chọn một ô để đoán nước tiếp theo.</p>}
        {room.guess && <p role="status">Bạn đã đoán {positionName(room.guess)}.</p>}
        {room.guessResult && <p role="status">Nước vừa đánh {positionName(room.guessResult.move)} · {room.guessResult.correct}/{room.guessResult.total} khán giả đoán trúng.</p>}
        <div className="actions">
          {room.role !== 'spectator' && connected && room.status === 'playing' && game.phase === 'playing' &&
            <button type="button" disabled={busy || game.drawOffer === room.role}
              onClick={() => move({ type: game.drawOffer ? 'accept-draw' : 'offer-draw' })}>
              {game.drawOffer === room.role ? 'Đã mời hòa' : game.drawOffer ? 'Chấp nhận hòa' : 'Mời hòa'}
            </button>}
          {room.status === 'playing' && game.phase === 'playing' && active?.stone && game.moves.length > 0 &&
            <button type="button" onClick={() => setShare(room.record)}>Tạo thử thách QR</button>}
          {room.result && <button type="button" onClick={() => setRecap(true)}>Bản tin sau trận</button>}
          {room.result && game.moves.length > 0 && <button type="button" onClick={() => setReview({record:room.record,
            initialMove:suggestedMove(game, room.role === 'spectator' ? undefined : room.role)})}>Nếu đi ô khác thì sao?</button>}
          <button type="button" onClick={leave} disabled={!connected || busy}>Rời phòng</button>
        </div>
      </div>
      {share && <ChallengeShare record={share} close={() => setShare(null)} />}
      {recap && <MatchRecap game={game} theme={theme} result={statusText(room, game)} close={() => setRecap(false)} />}
      {review && <PostgameReview {...review} difficulty="tactical" close={() => setReview(null)} />}
      {opponent && <Chat room={room} opponent={opponent.profile} disabled={!connected || busy} send={send} />}
    </aside>
  </div>
}

export default function OnlineApp({ exit }: { exit: () => void }) {
  const { lan, lanUrl } = useLanLink()
  const theme = useMatch((model) => model.theme)
  const { state, status, notice, send, tell, busy, retry } = useOnline()
  const online = status === 'connected'
  const room = state?.sync.room ?? null
  const game = state?.game ?? null
  const name = ({
    connecting: 'Đang kết nối…', connected: 'Đã kết nối', reconnecting: 'Đang kết nối lại…', unavailable: 'Mất kết nối',
  })[status]

  function goOffline(): void {
    if (room?.role !== 'spectator' && room?.status === 'playing'
        && !window.confirm('Chuyển sang offline sẽ tạm ngắt kết nối phòng đang chơi. Tiếp tục?')) return
    exit()
  }

  return <main className="app online-app" data-theme={theme}>
    <header className="site-bar">
      <button type="button" className="online-brand" onClick={goOffline} aria-label="Caro Omni">⌗ Caro Omni</button>
      <div className="bar-controls">
        {lan && <span className="connection-status">Wi-Fi nội bộ</span>}
        {!room && lanUrl && <WifiLink href={lanUrl} />}
        <span className="connection-status" data-connected={online} role="status">{name}</span>
        {!lan && !room && !state?.sync.queued && <a className="bar-link" href="?account=1">Tài khoản</a>}
        <button type="button" onClick={goOffline}>Chơi offline</button>
      </div>
    </header>
    {notice && <p className="notice online-notice" role="alert">{notice}</p>}
    {status === 'unavailable' && <div className="online-notice"><button type="button" onClick={retry}>Kết nối lại</button></div>}
    {room && game && state
      ? <MatchView key={room.roomId} room={room} game={game} received={state.received} connected={online} busy={busy} send={send} tell={tell} lan={lan === true} />
      : <LobbyView profile={state?.sync.profile} queued={state?.sync.queued ?? false} busy={busy} connected={online} send={send} tell={tell} />}
  </main>
}
