import { useEffect, useState } from 'react'
import { playerNameMaxLength, socialSchema, successSchema } from '@caro/shared-types/online'
import type { DuelCommand, Friend, FriendCommand } from '@caro/shared-types/online'
import { Dialog } from './dialogs'
import { apiFetch } from './mobile-server'
import { t } from './i18n'
import './friends.css'

function description(friend: Friend) {
  if (friend.invite) return t(friend.invite.side === 'sent' ? 'Đang chờ đấu' : 'Mời bạn đấu')
  if (friend.state === 'sent') return t('Đang chờ kết bạn')
  if (friend.state === 'received') return t('Muốn kết bạn')
  if (friend.presence === 'queued') return t('Đang tìm trận')
  if (friend.presence === 'waiting') return t('Đang chờ trong phòng')
  if (friend.presence === 'watching') return t('Đang xem đấu')
  if (friend.presence === 'playing') return t('Đang thi đấu')
  return t(friend.presence === 'available' ? 'Trong sảnh' : friend.presence === 'busy' ? 'Đang bận' : 'Ngoài sảnh')
}

export function Friends({ version, queued }: { version: number; queued: boolean }) {
  const [open, show] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [entries, setEntries] = useState<Friend[] | null>(null)
  const [error, setError] = useState('')
  const [failed, setFailed] = useState(false)
  const [attempt, refresh] = useState(0)
  const incoming = entries?.filter(f => f.state === 'received' || f.invite?.side === 'received').length ?? 0

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    void apiFetch('/api/caro/friends', { signal }, { authenticated: true }).then(async response => {
      if (!response.ok) throw new Error('Failed to fetch friends')
      const data = socialSchema.parse(await response.json() as unknown)
      if (signal.aborted) return
      setFailed(false)
      setEntries(data.entries)
    }).catch(() => { if (!signal.aborted) setFailed(true) })
    const timer = open ? setTimeout(() => refresh(n => n + 1), 10000) : undefined
    return () => { controller.abort(); clearTimeout(timer) }
  }, [open, version, attempt])

  async function submit(command: FriendCommand | DuelCommand) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const res = await apiFetch('action' in command ? '/api/caro/friends/duel' : '/api/caro/friends', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command),
      }, { authenticated: true })
      const data: unknown = await res.json()
      if (!res.ok) {
        const code = data && typeof data === 'object' && 'error' in data ? data.error : null
        if (code === 'unavailable') setError('Đang bận hoặc đã gửi lời mời đấu.')
        else if (code === 'expired') setError('Lời mời đấu đã hết hạn.')
        else if (code === 'not-found' && 'type' in command && command.type === 'request') setError('Không tìm thấy tên này.')
        else if (code === 'self') setError('Hãy nhập tên một người khác.')
        else if (code === 'duplicate') setError('Người chơi đã có trong danh sách.')
        else if (code === 'limit' || res.status === 429) setError('Quá nhiều lời mời. Hãy thử lại sau.')
        else setError('Không thể cập nhật. Vui lòng thử lại.')
        return
      }
      successSchema.parse(data)
      if ('type' in command && command.type === 'request') setName('')
    } catch {
      setError('Không thể cập nhật. Vui lòng thử lại.')
    } finally {
      setBusy(false)
      refresh(n => n + 1)
    }
  }

  return <>
    <button type="button" aria-label={t('Bạn bè')} onClick={() => { setError(''); show(true) }}>
      {t('Bạn bè')}{incoming > 0 && <strong className="social-count" role="status">{incoming}</strong>}
    </button>
    {open && <Dialog name={t('Bạn bè')} close={() => show(false)}>
      <form className="social-add" onSubmit={e => { e.preventDefault(); void submit({ type: 'request', username: name.trim() }) }}>
        <input required maxLength={playerNameMaxLength} value={name} onChange={e => setName(e.target.value)}
          placeholder={t('Tên người chơi')} aria-label={t('Tên người chơi')} />
        <button className="primary" disabled={busy || !name.trim()}>{t('Kết bạn')}</button>
      </form>
      {error && <p role="alert">{t(error)}</p>}
      {failed ? <button onClick={() => refresh(n => n + 1)}>{t('Tải lại danh sách')}</button>
        : !entries ? <p role="status">…</p> : !entries.length ? <p>{t('Nhập đúng tên người chơi để kết bạn.')}</p> : null}
      {entries?.some(f => f.state === 'friend') && <p>{t('Đấu riêng 15×15 · 5+3 · Không tính Elo · Lời mời có hiệu lực 60 giây.')}</p>}
      {entries?.map(f => <div className="social-row" key={f.id}>
        <div><strong>{f.username}</strong><small>{f.eloRating} Elo · {description(f)}</small></div>
        <div className="social-actions">
          {f.state === 'friend' && !f.invite && <button disabled={busy || queued || f.presence !== 'available' || entries.some(e => e.invite?.side === 'sent')}
            className="primary" onClick={() => void submit({ action: 'invite', id: f.id })}>{t('Mời đấu')}</button>}
          {f.invite?.side === 'received' && <button className="primary" disabled={busy || queued}
            onClick={() => void submit({ action: 'accept', id: f.id, offer: f.invite!.id })}>{t('Nhận đấu')}</button>}
          {f.invite && <button disabled={busy} onClick={() => void submit({ action: 'cancel', id: f.id, offer: f.invite!.id })}>
            {t(f.invite.side === 'sent' ? 'Hủy lời mời' : 'Từ chối')}</button>}
          {f.state === 'received' && <button className="primary" disabled={busy}
            onClick={() => void submit({ type: 'accept', id: f.id })}>{t('Đồng ý')}</button>}
          {!f.invite && <button disabled={busy} onClick={() => {
            if (f.state !== 'friend' || window.confirm(t('Hủy kết bạn?') + ' ' + f.username)) {
              void submit({ type: 'remove', id: f.id, state: f.state })
            }
          }}>{t(f.state === 'friend' ? 'Hủy kết bạn' : f.state === 'sent' ? 'Hủy lời mời' : 'Từ chối')}</button>}
        </div>
      </div>)}
    </Dialog>}
  </>
}
