import { t } from './i18n'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { GameState, Point } from '@caro/game-core'
import { useLanLink } from './lan-link'
import { PlayNav } from './play-nav'
import { ChallengeShare, TurnShare } from './challenge'
import { PlayerStatsDialog } from './player-stats'
import { Achievements } from './achievements'
import { Admin } from './admin'
import { Friends } from './friends'
import { MatchHistory } from './match-history'
import { TurnArena } from './turn-arena'
import { TurnTablesEntry } from './turn-tables'
import { ResultPanel, useResultPanel } from './result-panel'
import { MatchRecap } from './match-recap'
import type { GameRecord, Seat, Stone } from '@caro/shared-types'
import { bestOfSchema, matchSummarySchema, type MatchSummary, leaderboardSchema, onlineConfigSchema, publicRoomNameSchema } from '@caro/shared-types/online'
import type { ChatInput, Guest, MoveIntent, OnlineCommand, RoomSnapshot } from '@caro/shared-types/online'
import { positionName } from '@caro/ui-kit'
import { MistakeBook, PostgameReview, suggestedMove } from './postgame-review'
import { DailyPuzzle } from './daily-puzzle'
import type { ReviewStart } from './postgame-review'
import { BoardCanvas } from './board-canvas'
import './lobby.css'
import './series.css'
import { start, useMatch } from './model'
import { Dialog, SetupDialog, SettingsDialog, ruleLabels } from './dialogs'
import { useOnline } from './online-connection'
import { playStone, unlockAudio } from './audio'
import { apiFetch, nativeApp, useServerOrigin } from './mobile-server'
import { ServerSettings } from './server-settings'
import { PublicRooms } from './public-rooms'
import { appRoomInvitation, externalWebInvitation, localInviteHost, parseRoomInvitation, webRoomInvitation } from './room-invitation'
import type { RoomInvitation } from './room-invitation'

const emptyHints = [] as const
const emotes = { wave: '👋 Chào', nice: '👏 Hay lắm', thanks: '🙏 Cảm ơn', gg: '🤝 Trận hay' } as const
const ranks = [[1800, 'Đại kiện tướng'], [1600, 'Kim cương'], [1450, 'Bạch kim'], [1250, 'Vàng'], [1050, 'Bạc'], [-Infinity, 'Đồng']] as const

const seatStone = (game: GameState, seat: Seat): Stone | null =>
  game.firstStone === null ? null : seat === 'first' ? game.firstStone : game.firstStone === 1 ? 2 : 1

type Send = (command: OnlineCommand) => Promise<boolean>

function LobbyView({ exit, turnVersion, socialVersion, profile, queued, busy, connected, send, tell, origin, inviteBase, invitation, openInvitation }: {
  exit: () => void; turnVersion: number; socialVersion: number; profile: Guest | undefined; queued: boolean; busy: boolean; connected: boolean; send: Send; tell: (notice: string) => void;
  origin: string | null; inviteBase: string; invitation: RoomInvitation | null; openInvitation: (invite: RoomInvitation) => void;
}) {
  const [friends, setFriends] = useState(!!invitation)
  const [listed, setListed] = useState(false)
  const [publicRooms, setPublicRooms] = useState(false)
  const [computer, setComputer] = useState(false)
  const config = useMatch(state => state.game.config)
  const difficulty = useMatch(state => state.difficulty)
  const ready = useMatch(state => state.ready)
  const [stats, setStats] = useState(false)
  const [history, setHistory] = useState(false)
  const [leaders, setLeaders] = useState<readonly Guest[] | null>(null)
  const [code, setCode] = useState(invitation?.code ?? '')
  useEffect(() => {
    setCode(invitation?.code ?? '')
    if (invitation) setFriends(true)
  }, [invitation])
  const disabled = busy || !connected
  const incoming = parseRoomInvitation(code)
  const externalInvite = nativeApp ? null : externalWebInvitation(code, location.origin, inviteBase)
  const opensServer = nativeApp && incoming !== null && incoming.server !== null && incoming.server !== origin
  const joinDisabled = busy || (!connected && !opensServer)
  const openAppLink = !nativeApp && invitation ? appRoomInvitation(inviteBase, invitation.code) : null
  const title = ranks.find(([rating]) => (profile?.eloRating ?? 1200) >= rating)?.[1]
  useEffect(() => {
    if (!connected) return
    const controller = new AbortController()
    void apiFetch('/api/caro/leaderboard', { signal: controller.signal })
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
    const bestOf = bestOfSchema.safeParse(Number(data.get('bestOf')))
    if (!config.success || !bestOf.success) { tell('Cấu hình phòng chưa hợp lệ.'); return }
    const name = publicRoomNameSchema.safeParse(data.get('roomName'))
    if (listed && !name.success) { tell('Tên phòng không hợp lệ.'); return }
    void send({ type: 'create', config: config.data, bestOf: bestOf.data,
      ...(listed && name.success ? { publicName: name.data } : {}),
      password: String(data.get('password') ?? ''), spectators: data.has('spectators') })
  }

  function join(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (externalInvite) return
    if (!incoming) { tell('Nhập mã phòng sáu ký tự hoặc dán liên kết mời.'); return }
    if (opensServer) { openInvitation(incoming); return }
    const data = new FormData(event.currentTarget)
    const role = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'spectator' ? 'spectator' : 'player'
    void send({ type: 'join', code: incoming.code, password: String(data.get('password') ?? ''), role })
  }

  return <div className="online-lobby">
    <section className="online-heading">
      <div><h1>{t("Chơi online")}</h1></div>
      <div className="lobby-person">
        {connected && profile && <Admin key={'admin-' + profile.id} />}
        {connected && profile && !nativeApp && <Achievements key={'awards-' + profile.id} />}
        {connected && profile && <Friends key={profile.id} version={socialVersion} queued={queued} />}
        {profile && <div className="online-profile"><span>{profile.username}</span><strong>{profile.eloRating} {t("Elo ·")} {title && t(title)}</strong></div>}
      </div>
    </section>
    <section className="lobby-modes" aria-label={t('Chơi online')}>
      <button className="primary" type="button" aria-label={queued ? t('Hủy tìm trận') : t('Tìm trận')}
        aria-describedby="rank-mode" disabled={disabled} onClick={() => void send({ type: 'queue', enabled: !queued })}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M8 10h4m-2-2v4"/></svg>
        <span>{queued ? t('Hủy tìm trận') : t('Tìm trận')}<small id="rank-mode">{queued ? t('Đang tìm đối thủ…') : t('Ghép trận xếp hạng')}</small></span>
      </button>
      <button type="button" aria-expanded={friends} aria-controls="friend-rooms" disabled={queued}
        onClick={() => setFriends(!friends)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M16 4a4 4 0 0 1 0 8m2 3a5 5 0 0 1 4 5v1"/></svg>
        {t('Chơi với bạn')}
      </button>
      <button type="button" disabled={queued || !ready} onClick={() => setComputer(true)} aria-haspopup="dialog">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="4"/><path d="M12 6V2m-4 9v2m8-2v2M10 16h4"/></svg>
        {t('Đấu máy')}
      </button>
    </section>
    <div className="room-directory-head">
      <p className="lobby-settings" role="status">{t('Caro Việt Nam · 15 × 15 · 5 phút + 3 giây')}</p>
      {!nativeApp && <button type="button" disabled={disabled || queued} aria-haspopup="dialog" onClick={() => setPublicRooms(true)}>{t('Phòng công khai')}</button>}
    </div>
    {publicRooms && <PublicRooms close={() => setPublicRooms(false)} disabled={disabled || queued}
      create={() => { setFriends(true); setListed(true); setPublicRooms(false) }}
      join={(code, role) => { setPublicRooms(false); void send({ type: 'join', role, code, password: '' }) }} />}
    {computer && <SetupDialog current={{ config, difficulty, mode:'ai' }} close={() => setComputer(false)}
      accept={setup => { unlockAudio(); start(setup); exit() }} />}
    <div id="friend-rooms" hidden={!friends || queued}>
    <div className="online-cards room-options" data-invited={!!invitation}>
      <section className="online-card" aria-labelledby="create-room-label">
        <h2 id="create-room-label">{t(listed ? 'Tạo phòng công khai' : 'Tạo phòng riêng')}</h2>
        <form className="form-stack" onSubmit={create}>
          <div className="form-pair">
            <label>{t("Luật")}<select name="rule" defaultValue="caro-vietnamese">
              {Object.entries(ruleLabels).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
            </select></label>
            <label>{t("Bàn cờ")}<select name="size" defaultValue="15">{[15, 19, 20].map((value) => <option key={value} value={value}>{value} × {value}</option>)}</select></label>
          </div>
          <label>{t('Thể thức')}<select name="bestOf" defaultValue="1">
            <option value="1">BO1 · {t('Một ván')}</option>
            <option value="3">BO3 · {t('Thắng trước {n} ván', { n: 2 })}</option>
            <option value="5">BO5 · {t('Thắng trước {n} ván', { n: 3 })}</option>
          </select></label>
          <label>{t("Đồng hồ")}<select name="timer" defaultValue="fischer">
            <option value="fischer">{t("5 phút + 3 giây")}</option><option value="turn">{t("30 giây mỗi lượt")}</option><option value="none">{t("Không giới hạn")}</option>
          </select></label>
          {!nativeApp && <div className="check-list"><label><input type="checkbox" name="listed" checked={listed} onChange={e => setListed(e.target.checked)} /> {t('Hiển thị trong sảnh công khai')}</label></div>}
          {listed ? <label key="public">{t('Tên phòng')}<input name="roomName" required maxLength={40} autoComplete="off" placeholder={t('Phòng công khai')} />
            <small>{t('Công khai tên, ảnh và Elo. Phòng không có mật khẩu.')}</small></label>
            : <label key="private">{t("Mật khẩu phòng")}<input name="password" type="password" maxLength={64} placeholder={t("Không bắt buộc")} autoComplete="off" /></label>}
          <div className="check-list"><label><input type="checkbox" name="spectators" defaultChecked /> {t("Cho khán giả xem")}</label></div>
          <button className="primary" type="submit" disabled={disabled}>{t("Tạo phòng")}</button>
        </form>
      </section>
      <section className="online-card" aria-labelledby="join-room-label">
        <h2 id="join-room-label">{t("Vào phòng")}</h2>
        <form className="form-stack" onSubmit={join}>
          <label>{t("Mã phòng hoặc liên kết")}<input value={code} maxLength={512} onChange={(event) => setCode(event.target.value)}
            placeholder={t("VD A7K2M9")} autoCapitalize="characters" spellCheck={false} required /></label>
          {externalInvite ? <a className="bar-link primary" href={externalInvite}>{t('Mở liên kết mời')}</a> : <>
            <label>{t("Mật khẩu phòng")}<input name="password" type="password" maxLength={64} placeholder={t("Nếu có")} autoComplete="off" /></label>
            <button className="primary" type="submit" disabled={joinDisabled}>{t("Vào chơi")}</button>
            <button type="submit" value="spectator" disabled={joinDisabled}>{t("Xem với tư cách khán giả")}</button>
            {openAppLink && <a className="account-link" href={openAppLink}>{t('Mở trong ứng dụng Caro')}</a>}
          </>}
        </form>
      </section>
    </div>
    </div>
    {profile && !nativeApp && <nav className="lobby-tools" aria-label={t('Điều hướng')}>
      <DailyPuzzle />
      <MistakeBook />
      <button type="button" onClick={() => setHistory(true)}>{t("Lịch sử đấu")}</button>
      <button type="button" onClick={() => setStats(true)}>{t("Thành tích")}</button>
      <button type="button" onClick={() => document.getElementById('elo-rankings')?.focus()}>{t("Bảng xếp hạng Elo")}</button>
    </nav>}
    {profile && <TurnArena key={profile.id} version={turnVersion} socialVersion={socialVersion} connected={connected} queued={queued} />}
    <div className="lobby-scores">
      <section className="online-card ranked">
        {nativeApp && <div className="actions">
          <button type="button" disabled={!profile} onClick={() => setHistory(true)}>{t("Lịch sử đấu")}</button>
          <button type="button" disabled={!profile} onClick={() => setStats(true)}>{t("Thành tích")}</button>
        </div>}
        {stats && profile && <PlayerStatsDialog player={profile} close={() => setStats(false)} />}
        {history && <MatchHistory close={() => setHistory(false)} />}
        <h2 id="elo-rankings" tabIndex={-1}>{t("Bảng xếp hạng Elo")}</h2>
        {leaders?.length ? <ol className="leaderboard">{leaders.map((guest, index) =>
          <li key={guest.id}><span>{index + 1}</span><strong>{guest.username}</strong><span>{guest.eloRating}</span></li>)}</ol>
          : <p>{leaders ? t("Chưa có ván xếp hạng hoàn tất.") : t("Đang tải bảng xếp hạng…")}</p>}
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
  return Math.max(0, time - received)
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
      <strong>{player?.profile.username ?? t("Chờ người chơi")}</strong>
      {player && <span>{player.profile.eloRating} {t("Elo")}{room.role === seat ? ' ' + t("· Bạn") : ''}{!player.connected ? ' ' + t("· Mất kết nối") : ''}</span>}
    </div>
    {ms !== null && <strong className="clock" aria-label={t("Thời gian còn lại")}>{timeText(Math.max(0, ms - (current ? elapsed : 0)))}</strong>}
  </div>
}

function statusText(room: RoomSnapshot, game: GameState): string {
  if (room.status === 'waiting') return t("Chờ người thứ hai")
  if (room.status === 'paused') return t("Chờ kết nối lại")
  if (room.result) {
    const { winner, reason } = room.result
    if (reason === 'abandoned') return t("Ván đã hủy")
    if (winner === null) return t("Ván hòa")
    if (room.role !== 'spectator') return winner === room.role ? t("Bạn thắng") : t("Đối thủ thắng")
    return t('{name} thắng', { name: room.players[winner]?.profile.username ?? t('Người chơi') })
  }
  if (game.turn?.stone === null) return game.turn.seat === room.role ? t("Đến lượt bạn chọn màu") : t("Đang chọn màu")
  return game.turn?.seat === room.role ? t("Đến lượt bạn") : game.turn?.stone === 2 ? t("Đến lượt quân O") : t("Đến lượt quân X")
}

function Invite({ code, waiting, lan, inviteBase, tell }: {
  code: string; waiting: boolean; lan: boolean; inviteBase: string; tell: (message: string) => void;
}) {
  const [expanded, setExpanded] = useState<boolean | null>(null)
  const show = expanded ?? waiting
  const codeInput = useRef<HTMLInputElement>(null)
  const linkInput = useRef<HTMLInputElement>(null)
  const url = webRoomInvitation(inviteBase, code)
  async function copy(input: HTMLInputElement | null): Promise<void> {
    if (!input) return
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(input.value)
      else {
        input.focus()
        input.select()
        if (!document.execCommand('copy')) throw new Error('Manual copy required')
      }
      tell(input === codeInput.current ? 'Đã sao chép mã phòng.' : 'Đã sao chép liên kết.')
    } catch {
      input.focus()
      input.select()
      tell('Dùng lệnh Sao chép trên thiết bị.')
    }
  }
  return <div className="online-invite">
    {show ? <h3>{t("Mời bạn vào phòng")}</h3> : <span>{t("Mã phòng")} <strong aria-label={t("Mã phòng")}>{code}</strong></span>}
    <button type="button" onClick={() => setExpanded(!show)} aria-expanded={show}>{show ? t("Thu gọn lời mời") : t("Mời bạn vào phòng")}</button>
    {show && <div className="invite-detail">
      {lan && <p>{t("Kết nối cả hai thiết bị vào cùng Wi-Fi.")}</p>}
      {localInviteHost(new URL(url)) && <p>{t('Dùng địa chỉ Wi-Fi hoặc HTTPS của máy chủ để mời thiết bị khác.')}</p>}
      <label>{t("Liên kết mời")}<input ref={linkInput} value={url} readOnly onFocus={(event) => event.currentTarget.select()} /></label>
      <button type="button" onClick={() => void copy(linkInput.current)}>{t("Sao chép liên kết")}</button>
      {lan && <p>{t("Để vào bằng mã, mở")} <a href={new URL('?lan=1', url).href}>{new URL('?lan=1', url).href}</a> {t("trên thiết bị thứ hai rồi nhập mã phòng.")}</p>}
      <label>{t("Mã phòng")}<input ref={codeInput} value={code} readOnly onFocus={(event) => event.currentTarget.select()} /></label>
      <button type="button" onClick={() => void copy(codeInput.current)}>{t("Sao chép mã phòng")}</button>
    </div>}
  </div>
}

function UnreadCount({ count }: { count: number }) {
  return count ? <span className="chat-unread" aria-label={t('{count} tin chưa đọc', { count })}>{count}</span> : null
}

function Chat({ room, opponent, disabled, send, open, toggle, unread, markRead, obscured }: {
  room: RoomSnapshot; opponent: Guest; disabled: boolean; send: Send;
  open: boolean; toggle: () => void; unread: number; markRead: (id: string) => void; obscured: boolean
}) {
  const [text, setText] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const last = room.chat.at(-1)?.id
  useEffect(() => {
    const messages = log.current
    if (!open || !messages || !last || obscured) return
    messages.scrollTop = messages.scrollHeight
    // The open panel may be below the board on a phone, or in a background tab.
    let inView = false
    const check = () => { if (inView && !document.hidden) markRead(last) }
    const observer = new IntersectionObserver(([entry]) => {
      inView = !!entry?.isIntersecting && entry.intersectionRatio >= 0.5
      check()
    }, { threshold: 0.5 })
    observer.observe(messages)
    document.addEventListener('visibilitychange', check)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', check)
    }
  }, [last, open, obscured, markRead])
  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (disabled || !text.trim()) return
    const message: ChatInput = { kind: 'text', text: text.trim() }
    void send({ type: 'chat', roomId: room.roomId, message }).then((ok) => { if (ok) setText(draft => draft === text ? '' : draft) })
  }
  return <section id="match-chat" className="history-box online-chat" tabIndex={-1} aria-label={t("Chat riêng")}>
    <h2>
      <button className="chat-toggle" type="button" aria-expanded={open} aria-controls="match-messages" onClick={toggle}>
        <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" fill="none" aria-hidden="true">
          <path d="M3 7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4H9l-6 4Z" />
          <path d="M7 9h10M7 13h6" />
        </svg>
        <span>{t('Chat với {name}', { name: opponent.username })}</span>
        <UnreadCount count={unread} />
        <svg className="chat-chevron" width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.7" fill="none" aria-hidden="true">
          <path d="m3 6 5 5 5-5" />
        </svg>
      </button>
    </h2>
    <div id="match-messages" hidden={!open}>
      <div role="log" className="chat-log" aria-label={t("Tin nhắn trong phòng")} ref={log}>
        {room.chat.length ? room.chat.map(({ id, sender, message }) =>
          <p className="chat-message" data-own={sender !== opponent.username} key={id}>
            <strong>{sender === opponent.username ? sender : t("Bạn")}</strong>
            {message.kind === 'text' ? message.text : t(emotes[message.emote])}
          </p>)
          : <p className="chat-empty">{t("Chưa có tin nhắn.")}</p>}
      </div>
      <form onSubmit={submit} className="chat-form">
        <input aria-label={t("Tin nhắn")} placeholder={t("Nhắn cho đối thủ…")} maxLength={200} value={text} onChange={(event) => setText(event.target.value)} />
        <button type="submit" className="primary" disabled={disabled || !text.trim()}>{t("Gửi")}</button>
      </form>
      <div className="chat-emotes">{Object.entries(emotes).map(([key, label]) =>
        <button type="button" key={key} disabled={disabled} onClick={() => void send({
          type: 'chat', roomId: room.roomId, message: { kind: 'emote', emote: key as keyof typeof emotes },
        })}>{t(label)}</button>)}</div>
    </div>
  </section>
}

function useMatchSummary(id: string, connected: boolean) {
  const [saved, setSaved] = useState<{ id: string; data: MatchSummary } | null>(null)
  const data = saved?.id === id ? saved.data : null
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!connected || data !== null) return
    const controller = new AbortController()
    const { signal } = controller
    let timer: ReturnType<typeof setTimeout>
    // The room finishes before its SQL transaction commits. Never substitute
    // the latest match, which can belong to a previous game.
    async function read(attempt: number) {
      try {
        const response = await apiFetch(`/api/caro/matches/${id}/summary`, { signal }, { authenticated: true })
        if (response.ok) {
          const result = matchSummarySchema.parse(await response.json() as unknown)
          if (!signal.aborted) setSaved({ id, data: result })
          return
        }
      } catch { /* Wait for the next read if the connection briefly drops. */ }
      if (signal.aborted) return
      if (attempt >= 4) setFailed(true)
      else timer = setTimeout(() => void read(attempt + 1), 400 * 2 ** attempt)
    }
    setFailed(false)
    void read(0)
    return () => { controller.abort(); clearTimeout(timer) }
  }, [id, connected, data])
  return {
    avatars: [data?.firstAvatar, data?.secondAvatar],
    rating: data ? <span className="result-rating">{data.after - data.delta} → {data.after}
      <strong> ({data.delta > 0 ? '+' : ''}{data.delta})</strong></span> : failed || !connected ? '—' : '…',
  }
}

function SeriesScore({ room }: { room: RoomSnapshot }) {
  const { series, players } = room
  if (!series) return null
  // Keep names in their original order when the starting player alternates.
  const left = series.round % 2 ? 'first' : 'second'
  const right = left === 'first' ? 'second' : 'first'
  const winner = series.winner && players[series.winner]?.profile.username
  const detail = winner ? t('{name} thắng loạt đấu', { name: winner })
    : series.endedBy === 'abandoned' ? t('Loạt đấu đã hủy')
    : room.rematch ? t('{name} đã sẵn sàng', { name: players[room.rematch.seat]?.profile.username ?? '' })
    : room.result && !players[room.role === 'first' ? 'second' : 'first']?.connected ? t('Chờ kết nối lại')
    : t('Thắng trước {n} ván', { n: Math.ceil(series.bestOf / 2) })
  return <div className="series-score" role="status">
    <div>BO{series.bestOf} · {t('Ván {n}', { n: series.round })}</div>
    <div className="series-names">
      <span>{players[left]?.profile.username}</span>
      <b>{series[left]} – {series[right]}</b>
      <span>{players[right]?.profile.username ?? '…'}</span>
    </div>
    <div className={winner ? 'series-winner' : undefined}>{detail}
      {series.endedBy === 'forfeit' && ' · ' + t('Bỏ cuộc')}
    </div>
    {room.result && !series.endedBy && <div>{t('Đổi bên mỗi ván. Hòa không tính điểm.')}</div>}
  </div>
}

function MatchView({ room, game, received, connected, busy, send, tell, lan, inviteBase }: {
  lan: boolean; inviteBase: string;
  room: RoomSnapshot; game: GameState; received: number; connected: boolean; busy: boolean; send: Send; tell: (message: string) => void;
}) {
  const { theme, confirmTouch, sound } = useMatch()
  const opponent = room.role === 'first' ? room.players.second : room.role === 'second' ? room.players.first : null
  const [chatOpen, setChatOpen] = useState(false)
  const [lastRead, setLastRead] = useState<string | null>(null)
  const unread = room.chat.slice(room.chat.findIndex(item => item.id === lastRead) + 1)
    .filter(item => item.sender === opponent?.profile.username).length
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
  const panel = useResultPanel(room.role !== 'spectator', !!outcome)
  const summary = useMatchSummary(room.roomId, connected && panel.visible && outcome?.reason !== 'abandoned')
  const newest = game.moves.at(-1)
  useEffect(() => { setAim(null) }, [game, connected])

  function move(intent: MoveIntent): void {
    if (!connected || busy || room.role === 'spectator') return
    if (sound) unlockAudio()
    void send({ type: 'move', roomId: room.roomId, seqId: room.seq + 1, position: room.record.commands.length, intent }).then((ok) => {
      if (ok && intent.type === 'place' && sound) playStone(theme === 'goban')
    })
  }
  function rematch(action: 'offer' | 'cancel' | 'accept'): void {
    void send({ type: 'rematch', roomId: room.roomId, action, offer: room.rematch?.id ?? null })
  }
  const canResign = room.role !== 'spectator' && (room.status === 'playing' || room.status === 'paused')
  const betweenRounds = room.series && !room.series.endedBy && !!room.result
  function leave(): void {
    if (canResign) {
      if (window.confirm(t('Bạn muốn đầu hàng ván này?'))) move({ type: 'resign' })
      return
    }
    if (betweenRounds && room.role !== 'spectator' && !window.confirm(t('Rời phòng sẽ xử thua cả loạt đấu. Vẫn rời?'))) return
    void send({ type: 'leave', roomId: room.roomId })
  }

  async function findNext(): Promise<void> {
    if (await send({ type: 'leave', roomId: room.roomId })) {
      await send({ type: 'queue', enabled: true })
    } else panel.close()
  }
  const rematchButtons = room.result && room.mode === 'private' && connected && opponent?.connected &&
    (!room.rematch ? <button type="button" className="primary" disabled={busy} onClick={() => rematch('offer')}>{t(betweenRounds ? 'Sẵn sàng' : room.series ? 'Mời đấu loạt mới' : 'Mời tái đấu')}</button>
      : room.rematch.seat === room.role ? <button type="button" disabled={busy} onClick={() => rematch('cancel')}>{t(betweenRounds ? 'Hủy sẵn sàng' : 'Hủy lời mời')}</button>
      : <>
        <button type="button" className="primary" disabled={busy} onClick={() => rematch('accept')}>{t(betweenRounds ? 'Bắt đầu ván tiếp' : room.series ? 'Đấu loạt mới' : 'Đồng ý tái đấu')}</button>
        {!betweenRounds && <button type="button" disabled={busy} onClick={() => rematch('cancel')}>{t('Từ chối tái đấu')}</button>}
      </>)
  const canRematch = room.mode === 'private' && !!opponent?.connected
  return <div className="game-layout online-match">
    <section className="board-stage" aria-label={t("Bàn cờ online")}>
      <div className="board-header">
        <div><h1>{t("Cờ Caro")}</h1><p>{t(ruleLabels[game.config.rules.kind])} · {room.mode === 'ranked' ? t("Xếp hạng") : t("Phòng riêng")}{room.role === 'spectator' ? ' ' + t("· Đang xem") : ''}</p></div>
        {opponent && <a className="online-chat-jump" href="#match-chat" aria-controls="match-messages"
          onClick={event => {
            event.preventDefault()
            setChatOpen(true)
            requestAnimationFrame(() => {
              const chat = document.getElementById('match-chat')
              chat?.focus({ preventScroll: true })
              chat?.scrollIntoView({ block: 'center' })
            })
          }}>{t('Nhắn tin')}<UnreadCount count={unread} /></a>}
      </div>
      <RoomPlayer room={room} game={game} seat={room.role === 'second' ? 'first' : 'second'} elapsed={elapsed} mobile />
      <BoardCanvas game={game} round={0} theme={theme} enabled={canPlace || canGuess} confirmTouch={confirmTouch}
        aim={aim} hints={emptyHints} heatmap={emptyHints} markers={voteMarkers} onAim={setAim} onMove={pick} />
      <RoomPlayer room={room} game={game} seat={room.role === 'second' ? 'second' : 'first'} elapsed={elapsed} mobile />
      {aim && (canPlace || canGuess) && <button type="button" className="primary confirm" onClick={() => pick(aim)}>{canGuess ? t("Đoán") + ' ' : t("Đánh") + ' '}{positionName(aim)}</button>}
    </section>
    <aside className="match-panel">
      <div className="panel-main online-match-status">
        <div role="status"><h2>{statusText(room, game)}</h2></div>
        <SeriesScore room={room} />
        {room.reconnectUntil !== null && <p className="resume-info">{t('Còn {n} giây', { n: Math.ceil(Math.max(0, room.reconnectUntil - room.serverAt - elapsed) / 1000) })}</p>}
        {outcome && (outcome.reason === 'disconnect' || outcome.reason === 'resign' || outcome.reason === 'timeout') &&
          <p className="resume-info">{outcome.reason === 'disconnect' ? t("Hết thời gian kết nối lại") : outcome.reason === 'resign' ? t("Một bên rời trận") : t("Hết giờ")}</p>}
        <div className="desktop-players">
          <RoomPlayer room={room} game={game} seat="first" elapsed={elapsed} />
          <RoomPlayer room={room} game={game} seat="second" elapsed={elapsed} />
        </div>
        {outcome && room.role !== 'spectator' && !panel.visible && <>
          <button className="result-trigger" type="button" onClick={panel.show}>{t('Xem kết quả')}</button>
          {rematchButtons && <div className="actions">{rematchButtons}</div>}
        </>}
        <p className="spectator-count">{room.spectators} {t("đang xem")}{newest ? ' ' + t("· Nước cuối") + ' ' + positionName(newest) : ''}</p>
      </div>
      <div className="panel-main online-match-controls">
        {!outcome && <Invite code={room.code} waiting={room.status === 'waiting'} lan={lan} inviteBase={inviteBase} tell={tell} />}
        {enabled && active?.stone === null && <div className="opening-actions">
          <button type="button" onClick={() => move({ type: 'choose-color', stone: 1 })}>{t("Chọn X")}</button>
          <button type="button" onClick={() => move({ type: 'choose-color', stone: 2 })}>{t("Chọn O")}</button>
          {game.phase === 'second-choice' && <button type="button" onClick={() => move({ type: 'extend-opening' })}>{t("Đặt thêm hai quân")}</button>}
        </div>}
        {canGuess && <p>{t("Chọn một ô để đoán nước tiếp theo.")}</p>}
        {room.guess && <p role="status">{t("Bạn đã đoán")} {positionName(room.guess)}.</p>}
        {room.guessResult && <p role="status">{t("Nước vừa đánh")} {positionName(room.guessResult.move)} · {room.guessResult.correct}/{room.guessResult.total} {t("khán giả đoán trúng.")}</p>}
        <div className="actions">
          {room.role !== 'spectator' && connected && room.status === 'playing' && game.phase === 'playing' &&
            <button type="button" disabled={busy || game.drawOffer === room.role}
              onClick={() => move({ type: game.drawOffer ? 'accept-draw' : 'offer-draw' })}>
              {game.drawOffer === room.role ? t("Đã mời hòa") : game.drawOffer ? t("Chấp nhận hòa") : t("Mời hòa")}
            </button>}
          {room.status === 'playing' && game.phase === 'playing' && active?.stone && game.moves.length > 0 &&
            <button type="button" onClick={() => setShare(room.record)}>{t("Tạo thử thách QR")}</button>}
          {room.result && <button type="button" onClick={() => setRecap(true)}>{t("Bản tin sau trận")}</button>}
          {room.result && game.moves.length > 0 && <button type="button" onClick={() => setReview({record:room.record,
            initialMove:suggestedMove(game, room.role === 'spectator' ? undefined : room.role)})}>{t("Nếu đi ô khác thì sao?")}</button>}
          <button type="button" onClick={leave} disabled={!connected || busy}>{canResign ? t("Đầu hàng") : t("Rời phòng")}</button>
        </div>
      </div>
      {opponent && <Chat room={room} opponent={opponent.profile} disabled={!connected || busy} send={send}
        open={chatOpen} toggle={() => setChatOpen(value => !value)} unread={unread} markRead={setLastRead}
        obscured={panel.visible || !!review || !!share || recap} />}
      {outcome && panel.visible && !recap && !review && !share &&
        <ResultPanel panel={panel} title={statusText(room, game)} game={game} sound={sound}
          startedAt={room.record.startedAt} finishedAt={room.finishedAt}
          {...(room.players.second ? { players: [room.players.first.profile, room.players.second.profile] as const } : {})}
          kind={outcome.reason === 'abandoned' ? 'void' : !outcome.winner ? 'draw' : outcome.winner === room.role ? 'won' : 'lost'}
          reason={outcome.reason}
          avatars={summary.avatars}
          rating={room.mode === 'ranked' && outcome.reason !== 'abandoned' && summary.rating}
          secondary={(canRematch || room.mode === 'ranked') &&
            <button type="button" disabled={!connected || busy} onClick={leave}>{t('Về sảnh')}</button>}>
          <SeriesScore room={room} />
          {!connected ? <span role="status">{t('Đang kết nối lại…')}</span> : room.mode === 'ranked'
            ? <button className="primary" disabled={busy} onClick={() => void findNext()}>{t('Tìm trận mới')}</button>
            : canRematch ? rematchButtons
            : <button className="primary" disabled={busy} onClick={leave}>{t('Về sảnh')}</button>}
          {game.moves.length > 0 && <button type="button" onClick={() => {
            panel.close()
            setReview({ record: room.record, initialMove: suggestedMove(game, room.role === 'spectator' ? undefined : room.role) })
          }}>{t('Phân tích AI')}</button>}
          {outcome.reason === 'five' && room.role !== 'spectator' && <TurnTablesEntry renderShare={prefix => <TurnShare prefix={prefix} />} record={room.record} />}
        </ResultPanel>}
      {share && <ChallengeShare record={share} close={() => setShare(null)} />}
      {recap && <MatchRecap game={game} theme={theme} result={statusText(room, game)} close={() => setRecap(false)} />}
      {review && <PostgameReview {...review} seat={room.role} matchId={room.roomId} difficulty="tactical" close={() => setReview(null)} />}
    </aside>
  </div>
}

export default function OnlineApp({ exit, invitation, openInvitation, onSessionExpired }: {
  exit: () => void; invitation: RoomInvitation | null; openInvitation: (invite: RoomInvitation) => void;
  onSessionExpired: () => void
}) {
  const origin = useServerOrigin()
  const { accounts, lan, publicUrl } = useLanLink()
  const inviteBase = publicUrl ?? origin ?? location.href
  const theme = useMatch((model) => model.theme)
  const ready = useMatch((model) => model.ready)
  const [settings, setSettings] = useState(false)
  const [showNetwork, setShowNetwork] = useState(false)
  const { state, status, turnVersion, socialVersion, stats, notice, send, tell, busy, retry } = useOnline(origin, onSessionExpired)
  const online = status === 'connected'
  const room = state?.sync.room ?? null
  const game = state?.game ?? null
  const name = ({
    connecting: t("Đang kết nối…"), connected: t("Đã kết nối"), reconnecting: t("Đang kết nối lại…"), unavailable: t("Mất kết nối"),
  })[status]

  function goOffline(): void {
    if (room?.role !== 'spectator' && room?.status === 'playing'
        && !window.confirm(t("Chuyển sang offline sẽ tạm ngắt kết nối phòng đang chơi. Tiếp tục?"))) return
    exit()
  }

  return <main className="app online-app play-shell" data-theme={theme}>
    <PlayNav online switchScreen={goOffline} settings={ready ? () => setSettings(true) : undefined}
      account={(!nativeApp || (!!origin && accounts !== false)) && !lan && !room && !state?.sync.queued}>
      {lan && <span className="connection-status">{t("Wi-Fi nội bộ")}</span>}
      {(!nativeApp || origin) && <button type="button" className="connection-status" data-connected={online}
        aria-label={t("Thông tin kết nối")} title={t("Thông tin kết nối")} onClick={() => setShowNetwork(true)}>
        <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M2 14v-3m4 3V8m4 6V5m4 9V2" />
        </svg>
        {stats ? stats.rtt + ' ms' : name}
      </button>}
    </PlayNav>
    {showNetwork && <Dialog name={t("Thông tin kết nối")} close={() => setShowNetwork(false)}>
      <p role="status">{name}</p>
      <dl className="network-details">
        <dt>{t("Giao thức")}</dt><dd>{stats?.transport ?? '—'}</dd>
        <dt>{t("Độ trễ khứ hồi")}</dt><dd>{stats ? stats.rtt + ' ms' : '—'}</dd>
        <dt>{t("Tài khoản trực tuyến")}</dt><dd>{stats?.players ?? '—'}</dd>
        <dt>{t("Ván đang diễn ra")}</dt><dd>{stats?.matches ?? '—'}</dd>
        <dt>{t("Đang chờ ghép trận")}</dt><dd>{stats?.queued ?? '—'}</dd>
        {room && <><dt>{t("Phiên bản bàn cờ")}</dt><dd>{room.revision}</dd>
          {room.role !== 'spectator' && <><dt>{t("Lệnh đã xác nhận")}</dt><dd>{room.seq}</dd></>}</>}
      </dl>
    </Dialog>}
    {settings && <SettingsDialog close={() => setSettings(false)} allowServerChange={!room && !state?.sync.queued} />}
    {nativeApp && !origin && <div className="online-notice"><ServerSettings /></div>}
    {notice && <p className="notice online-notice" role="alert">{t(notice)}</p>}
    {nativeApp && room && invitation && invitation.code !== room.code && <p className="notice online-notice" role="status">
      {t('Rời phòng hiện tại để mở lời mời vào phòng {code}.', { code: invitation.code })}
    </p>}
    {status === 'unavailable' && (!nativeApp || origin) &&
      <div className="online-notice"><button type="button" onClick={retry}>{t("Kết nối lại")}</button></div>}
    {room && game && state
      ? <MatchView key={room.roomId} room={room} game={game} received={state.received} connected={online} busy={busy}
        send={send} tell={tell} lan={lan === true} inviteBase={inviteBase} />
      : <LobbyView exit={exit} turnVersion={turnVersion} socialVersion={socialVersion} profile={state?.sync.profile} queued={state?.sync.queued ?? false} busy={busy} connected={online}
        send={send} tell={tell} origin={origin} inviteBase={inviteBase} invitation={invitation} openInvitation={openInvitation} />}
  </main>
}
