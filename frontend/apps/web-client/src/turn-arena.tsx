import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { replay, type Point } from '@caro/game-core'
import { socialSchema, successSchema, turnDuelStateSchema, type TurnDuelCommand, type TurnDuelState, type Friend } from '@caro/shared-types/online'
import { positionName } from '@caro/ui-kit'
import { t } from './i18n'
import { apiFetch } from './mobile-server'
import { Dialog } from './dialogs'
import { BoardCanvas } from './board-canvas'
import { useMatch } from './model'
import { tryInWorker } from './turn-tables-client'
import type { TurnAttempt } from '@caro/ai-engine/turn-tables'
import { PracticeCard, type TrainingGame } from './practice-card'
import './turn-arena.css'

type Duel = NonNullable<TurnDuelState['duel']>
type Active = Exclude<Duel, {phase:'pending'}>
type Send = (command: TurnDuelCommand) => void
const url = '/api/caro/turn-duel'

function FriendPicker({ version, submit, disabled }: { version: number; submit: (id: string) => void; disabled: boolean }) {
  const [friends, setFriends] = useState<Friend[] | null>()
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    void apiFetch('/api/caro/friends', { signal }, { authenticated: true }).then(async res => {
      if (!res.ok) throw new Error('Friends unavailable')
      const { entries } = socialSchema.parse(await res.json() as unknown)
      if (!signal.aborted) setFriends(entries.filter(friend => friend.state === 'friend' && friend.presence === 'available'))
    }).catch(() => { if (!signal.aborted) setFriends(null) })
    return () => controller.abort()
  }, [version])
  return <div className="arena-options">
    <p>{t('Cùng thử một thế trong 45 giây. Không tính Elo.')}</p>
    {friends === null ? <p role="alert">{t('Không thể kết nối.')}</p> : friends?.length === 0
      ? <p>{t('Chưa có bạn nào đang rảnh trong sảnh.')}</p>
      : friends?.map(friend => <button key={friend.id} disabled={disabled} onClick={() => submit(friend.id)}>{friend.username}</button>)}
  </div>
}

function Choice({ player, verdict, point, select, selected }: {
  player: string; verdict: Duel['mineVerdict']; point: Point | null; select: () => void; selected: boolean
}) {
  const label = verdict === 'win' ? 'Thắng ngay' : verdict === 'blocked' ? 'Đã chặn nước thắng kế tiếp'
    : verdict === 'threat' ? 'Vẫn còn đe dọa' : 'Chưa chốt'
  return <button disabled={!point} onClick={select} aria-pressed={selected && !!point}>
    {player} {point && '· ' + positionName(point)}<small>{t(label)}</small>
  </button>
}

function DuelBoard({ duel, send, seconds, disabled }: { duel: Active; send: Send; seconds: number; disabled: boolean }) {
  const [aim, setAim] = useState<Point | null>(null)
  const [side, select] = useState<'mine' | 'other'>(duel.mine ? 'mine' : 'other')
  const [example, setExample] = useState<{ key: string; branch: TurnAttempt | null }>()
  const theme = useMatch(state => state.theme)
  const revealed = duel.phase === 'revealed'
  const point = revealed ? duel[side] : null
  const key = point ? positionName(point) : ''
  const prefix = useMemo(() => duel.prefix, [duel.id])
  useEffect(() => {
    if (!point) return
    const controller = new AbortController()
    void tryInWorker(prefix, point, controller.signal)
      .then(branch => { if (!controller.signal.aborted) setExample({ key, branch }) })
      .catch(() => { if (!controller.signal.aborted) setExample({ key, branch: null }) })
    return () => controller.abort()
  }, [prefix, key])
  const branch = example?.key === key ? example.branch : undefined
  const original = useMemo(() => replay(prefix), [prefix])
  const game = useMemo(() => branch ? replay(branch.record) : original, [original, branch])
  const enabled = !revealed && !duel.locked && seconds > 0 && !disabled
  return <div className="turn-layout">
    <BoardCanvas game={game} round={0} theme={theme} confirmTouch enabled={enabled} aim={enabled ? aim : null}
      onAim={setAim} onMove={setAim} hints={[]} heatmap={[]} markers={branch?.threats.map(p => ({...p, label:'!'}))
        ?? (duel.mine && !revealed ? [{...duel.mine, label: '✓'}] : [])} />
    <div className="turn-side">
      {revealed ? <>
        <div className="arena-options">
          <Choice player={t('Bạn')} point={duel.mine} verdict={duel.mineVerdict} selected={side === 'mine'} select={() => select('mine')} />
          <Choice player={duel.peer} point={duel.other} verdict={duel.otherVerdict} selected={side === 'other'} select={() => select('other')} />
        </div>
        {branch?.reply && <p>{t('Đáp trả tại {cell}', {cell: positionName(branch.reply)})}</p>}
        {branch === null && <p role="alert">{t('Chưa tải được thế cờ.')}</p>}
        <button className="primary" disabled={disabled} onClick={() => send({type:'dismiss', id:duel.id})}>{t('Xong')}</button>
      </> : <>
        <h3>{original.turn?.stone === 1 ? 'X' : 'O'} · {duel.peer} · {seconds}s</h3>
        <p role="status">{duel.locked ? t('Đã chốt. Đang chờ công bố…') : t('Chọn một ô rồi chốt nước.')}</p>
        <button className="primary" disabled={!aim || !enabled} onClick={() => aim && send({type:'pick', id:duel.id, move:aim})}>
          {duel.mine ? positionName(duel.mine) : aim ? t('Chốt {cell}', {cell: positionName(aim)}) : t('Chốt nước')}
        </button>
      </>}
    </div>
  </div>
}

export function TurnArena({ version, socialVersion, connected, queued }: { version: number; socialVersion: number; connected: boolean; queued: boolean }) {
  const [session, setSession] = useState<{ duel: Duel | null; expires: number }>()
  const [generation, reload] = useState(0)
  const refresh = useCallback(() => reload(n => n + 1), [])
  const [invite, setInvite] = useState<TrainingGame | null>(null)
  const [minimized, minimize] = useState(false)
  const [failed, setFailed] = useState(false)
  const [rejected, setRejected] = useState(false)
  const posting = useRef(false)
  const [busy, setBusy] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const duel = session?.duel

  useEffect(() => {
    if (!connected || queued) return
    const controller = new AbortController()
    const { signal } = controller
    void apiFetch(url, { signal }, { authenticated: true }).then(async res => {
      if (res.status === 401) return
      if (!res.ok) throw new Error('Duel unavailable')
      const next = turnDuelStateSchema.parse(await res.json() as unknown)
      if (signal.aborted) return
      setFailed(false)
      if (next.duel) setInvite(null)
      const remaining = (next.duel?.deadline ?? next.serverAt) - next.serverAt
      setSeconds(Math.max(0, Math.ceil(remaining / 1000)))
      setSession({duel: next.duel, expires: performance.now() + remaining})
    }).catch(() => { if (!signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [version, connected, queued, generation])

  useEffect(() => {
    const wake = () => { if (!document.hidden) refresh() }
    document.addEventListener('visibilitychange', wake)
    const timer = duel || failed ? setInterval(refresh, 12000) : undefined
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', wake) }
  }, [!!duel, failed, refresh])

  useEffect(() => {
    minimize(false)
    setRejected(false)
  }, [duel?.id, duel?.phase])
  useEffect(() => {
    if (!session?.duel) return
    const timer = setInterval(() => {
      const ms = session.expires - performance.now()
      setSeconds(Math.max(0, Math.ceil(ms / 1000)))
      if (ms <= 0) { clearInterval(timer); refresh() }
    }, 250)
    return () => clearInterval(timer)
  }, [session, refresh])

  async function post(command: TurnDuelCommand) {
    if (posting.current || !connected) return
    posting.current = true
    setBusy(true)
    setRejected(false)
    try {
      const res = await apiFetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command),
      }, { authenticated: true })
      if (!res.ok) throw new Error('Duel changed')
      successSchema.parse(await res.json() as unknown)
    } catch { setRejected(true) }
    finally { posting.current = false; setBusy(false); refresh() }
  }

  if (queued) return null
  const disabled = busy || !connected || failed
  const issue = !connected || failed ? t('Không thể kết nối.') : rejected ? t('Yêu cầu không còn hợp lệ. Hãy thử lại.') : null
  const error = issue && <p role="alert">{issue}</p>
  const show = duel && duel.phase !== 'pending' && !minimized
  return <>
    {!show && !invite && error}
    {session && <div hidden={!!duel}><PracticeCard invite={setInvite} /></div>}
    {!duel ? <>
      {invite?.matchId && <Dialog name={t('Thách bạn')} close={() => { setInvite(null); setRejected(false) }}>
        <FriendPicker version={socialVersion} disabled={disabled} submit={friendshipId => {
          if (invite.matchId) void post({type:'invite', matchId:invite.matchId, friendshipId, prefixLength:invite.prefix.commands.length})
        }} />
        {error}
      </Dialog>}
    </> : <section className="arena-panel" aria-label={t('Đảo thế')}>
      <div><h2>{t('Đảo thế')} · {duel.peer}</h2>
        <p>{t('Cùng thử một thế trong 45 giây. Không tính Elo.')}</p></div>
      {duel.phase === 'pending' ? <div className="arena-buttons">
        <span>{seconds}s</span>
        {duel.side === 'received' && <button className="primary" disabled={disabled || !seconds}
          onClick={() => void post({ type:'accept', id:duel.id })}>{t('Nhận lời')}</button>}
        <button disabled={disabled} onClick={() => void post({type:'cancel', id:duel.id})}>
          {t(duel.side === 'received' ? 'Bỏ qua' : 'Hủy')}</button>
      </div> : <>
        <button className="primary" onClick={() => minimize(false)}>{t('Đảo thế')} · {seconds}s</button>
        {show && <Dialog name={t('Đảo thế')} className="turn-dialog arena-dialog" close={() => minimize(true)}>
          {error}
          <DuelBoard key={duel.id + duel.phase} duel={duel} disabled={disabled} seconds={seconds} send={post} />
        </Dialog>}
      </>}
    </section>}
  </>
}
