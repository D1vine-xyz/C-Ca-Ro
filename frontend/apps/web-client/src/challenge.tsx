import { t } from './i18n'
import { useEffect, useState } from 'react'
import type { GameState, Point } from '@caro/game-core'
import type { GameRecord, Stone } from '@caro/shared-types'
import { positionName, samePoint } from '@caro/ui-kit'
import { BoardCanvas } from './board-canvas'
import { runSearch } from './bot'
import { challengeUrl, decodeChallenge, decodeRecord, encodeChallenge } from './challenge-link'
import { TurnTablesChallenge } from './turn-tables'
import { Dialog, ruleLabels } from './dialogs'
import { LanguagePicker } from './language-picker'
import { useLanLink } from './lan-link'
import { useMatch } from './model'
import { nativeApp, useServerOrigin } from './mobile-server'
import { localInviteHost } from './room-invitation'

const turnTag = 'turn.'

export function TurnShare({ prefix }: { prefix: GameRecord }) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" onClick={() => setOpen(true)}>{t('Thách bạn cứu thế cờ')}</button>
    {open && <ChallengeShare record={prefix} turn close={() => setOpen(false)} />}
  </>
}

export function ChallengeShare({ record, close, turn = false }: { record: GameRecord; close: () => void; turn?: boolean }) {
  const [address, setAddress] = useState<string>()
  const {lanUrl, publicUrl} = useLanLink()
  const origin = useServerOrigin()
  const base = address ?? publicUrl ?? lanUrl ?? (nativeApp ? origin ?? '' : new URL(location.pathname, location.origin).href)
  const [token, setToken] = useState('')
  const [qr, setQr] = useState('')
  const [notice, setNotice] = useState('')
  let url: URL | undefined
  try { if (token) url = challengeUrl(base, turn ? turnTag + token : token) } catch { /* Wait for a valid base URL. */ }
  const link = url?.href ?? ''
  const loopback = url && localInviteHost(url)
  useEffect(() => {
    let active = true
    void encodeChallenge(record).then(value => { if (active) setToken(value) })
      .catch(error => { if (active) setNotice(error instanceof Error ? error.message : 'Chưa tạo được thử thách.') })
    return () => { active = false }
  }, [record])
  useEffect(() => {
    setQr('')
    if (!link || link.length > 2100) return
    let active = true
    void import('qrcode').then(({toDataURL}) => toDataURL(link, {margin: 3, width: 320, errorCorrectionLevel: 'L'}))
      .then(value => { if (active) setQr(value) })
      .catch(() => { if (active) setNotice('Chưa tạo được QR. Bạn có thể sao chép liên kết.') })
    return () => { active = false }
  }, [link])
  async function copy() {
    try { await navigator.clipboard.writeText(link); setNotice('Đã sao chép liên kết thử thách.') }
    catch { setNotice('Chạm vào ô liên kết để chọn và sao chép.') }
  }
  return <Dialog name={t("Thách bạn cứu thế cờ")} close={close}>
    <div className="form-stack">
      <label>{t("Địa chỉ trang Caro cho người nhận")}<input type="url" value={base} onChange={event => setAddress(event.target.value)} /></label>
      {loopback && <p className="notice">{t("Bạn bè trên máy khác cần địa chỉ Wi-Fi của máy chủ hoặc địa chỉ web đã triển khai.")}</p>}
      {qr && <><img className="challenge-qr" src={qr} alt={t("Mã QR thử thách thế cờ")} width={280} height={280} />
        <a className="recap-download" download="caro-thu-thach.png" href={qr}>{t("Tải mã QR")}</a></>}
      {link.length > 2100 && <p>{t("Thế cờ này cần gửi bằng liên kết.")}</p>}
      {link && <><label>{t("Liên kết thử thách")}<input value={link} readOnly onFocus={event => event.currentTarget.select()} /></label>
        <button type="button" className="primary" onClick={() => void copy()}>{t("Sao chép liên kết")}</button></>}
      {token && !url && <p>{t("Nhập địa chỉ HTTP hoặc HTTPS của trang Caro.")}</p>}
      {notice && <p role="status">{t(notice)}</p>}
    </div>
  </Dialog>
}

const directions = [-1, 0, 1] as const
function winningCells(game: GameState, stone: Stone, board = game.board): Point[] {
  const tested = new Set<string>()
  const winners: Point[] = []
  for (const move of game.moves) {
    if (move.player !== stone) continue
    for (const dr of directions) for (const dc of directions) {
      const row = move.row + dr, col = move.col + dc
      const key = row + ',' + col
      if (tested.has(key) || !board.contains(row, col) || board.stoneAt(row, col) !== 0) continue
      tested.add(key)
      const placement = board.place({row, col}, stone, game.config.rules)
      if (placement.ok && placement.winningLine) winners.push({row, col})
    }
  }
  return winners
}

function defensiveCells(game: GameState, stone: Stone, threat: Point): Point[] {
  const enemy = stone === 1 ? 2 : 1
  const attack = game.board.place(threat, enemy, game.config.rules)
  if (!attack.ok || !attack.winningLine) return []
  const {start, end} = attack.winningLine
  const dr = Math.sign(end.row - start.row), dc = Math.sign(end.col - start.col)
  const candidates = game.config.rules.kind === 'caro-vietnamese' ? [
    threat, {row: start.row - dr, col: start.col - dc}, {row: end.row + dr, col: end.col + dc},
  ] : [threat]
  return candidates.filter(point => {
    if (!game.board.contains(point.row, point.col)) return false
    const defense = game.board.place(point, stone, game.config.rules)
    return defense.ok && winningCells(game, enemy, defense.board).length === 0
  })
}

function Puzzle({game, record}: Awaited<ReturnType<typeof decodeChallenge>>) {
  const {theme, confirmTouch} = useMatch()
  const stone = game.turn!.stone!
  const enemy = stone === 1 ? 2 : 1
  const [{wins, defenses}] = useState(() => {
    const wins = winningCells(game, stone)
    const threat = wins.length ? undefined : winningCells(game, enemy)[0]
    return {wins, defenses: threat ? defensiveCells(game, stone, threat) : []}
  })
  const [aim, setAim] = useState<Point | null>(null)
  const [feedback, setFeedback] = useState('')
  const [solution, setSolution] = useState<Point | null>(null)
  const [pending, setPending] = useState<Point | null>(null)
  useEffect(() => {
    if (!pending) return
    const controller = new AbortController()
    void runSearch(record, 'tactical', controller.signal).then(result => {
      if (controller.signal.aborted) return
      const ranked = result.heatmap.length ? result.heatmap : result.action?.type === 'place' ? [result.action] : []
      const choices = ranked.filter(point => game.board.contains(point.row, point.col)).slice(0, 3)
      const match = choices.some(point => samePoint(point, pending))
      setFeedback(match ? 'Bạn đã tìm được một trong các nước máy gợi ý.' : 'Máy ưu tiên ô khác. Thử thêm một nước nhé!')
      if (match) setSolution(pending)
    }).catch(() => { if (!controller.signal.aborted) setFeedback('Chưa kiểm tra được. Hãy thử lại.') })
      .finally(() => { if (!controller.signal.aborted) setPending(null) })
    return () => controller.abort()
  }, [game, pending, record])

  function answer(point: Point) {
    if (pending || solution) return
    const placed = game.board.place(point, stone, game.config.rules)
    if (!placed.ok) return
    setAim(null)
    if (!wins.length && !defenses.length) { setPending(point); return }
    const correct = wins.length ? !!placed.winningLine : defenses.some(cell => samePoint(point, cell))
    setFeedback(correct ? (wins.length ? 'Chính xác! Nước này thắng ngay.' : 'Chính xác! Đối thủ hết nước thắng ngay.')
      : wins.length ? 'Ô này chưa kết thúc ván. Thử ô khác!' : 'Đối thủ vẫn có thể thắng ở lượt sau. Thử ô khác!')
    if (correct) setSolution(point)
  }

  return <main className="app" data-theme={theme}>
    <div className="game-layout challenge-page">
      <section className="board-stage">
        <div className="board-header"><div><h1>{t("Thách bạn cứu thế cờ")}</h1><p>{t(ruleLabels[game.config.rules.kind])} {t("· Lượt")} {stone === 1 ? 'X' : 'O'}</p></div></div>
        <BoardCanvas game={game} theme={theme} round={0} enabled={!solution && !pending} confirmTouch={confirmTouch}
          aim={aim} hints={[]} markers={solution ? [{...solution, label: '✓'}] : []}
          heatmap={[]} onAim={setAim} onMove={answer} />
        {aim && !solution && !pending && <button type="button" className="primary confirm" onClick={() => answer(aim)}>{t("Thử")} {positionName(aim)}</button>}
      </section>
      <aside className="panel-main">
        <h2>{wins.length ? t("Thắng trong một nước") : defenses.length ? t("Chặn nước thắng ngay") : t("Tìm một nước hay")}</h2>
        <p>{wins.length || defenses.length ? t("Chọn ô trống để kiểm tra đáp án.") : t("Chọn một trong ba nước máy ưu tiên ở thế cờ này.")}</p>
        <p role="status">{pending ? t("Đang kiểm tra…") : t(feedback)}</p>
        {solution && <button type="button" onClick={() => { setSolution(null); setFeedback('') }}>{t("Giải lại")}</button>}
        <a className="account-link challenge-home" href="?play=1">{t("Về bàn cờ")}</a>
      </aside>
    </div>
  </main>
}

export default function ChallengePage({ token }: { token: string }) {
  const theme = useMatch(model => model.theme)
  const turn = token.startsWith(turnTag)
  const [prefix, setPrefix] = useState<GameRecord | null>(null)
  const [data, setData] = useState<Awaited<ReturnType<typeof decodeChallenge>> | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    setFailed(false)
    setData(null)
    setPrefix(null)
    const request = turn
      ? decodeRecord(token.slice(turnTag.length)).then(value => { if (active) setPrefix(value) })
      : decodeChallenge(token).then(value => { if (active) setData(value) })
    void request.catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [token, turn])
  if (prefix && turn) {
    return <main className="app" data-theme={theme}>
      <TurnTablesChallenge prefix={prefix} close={() => location.replace('?play=1')} />
    </main>
  }
  return <><div className="challenge-language"><LanguagePicker /></div>
    {data ? <Puzzle {...data} /> : <main className="app"><p role="status">{failed ? t("Liên kết thử thách bị thiếu hoặc không hợp lệ.") : t("Đang mở thử thách…")}</p>
    <a href="?play=1">{t("Về bàn cờ")}</a></main>}</>
}
