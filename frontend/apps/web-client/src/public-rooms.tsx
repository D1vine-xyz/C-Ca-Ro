import { useEffect, useState } from 'react'
import { publicRoomsSchema } from '@caro/shared-types/online'
import type { PublicRoom } from '@caro/shared-types/online'
import { Dialog, ruleLabels } from './dialogs'
import { apiFetch } from './mobile-server'
import { withRequestTimeout } from './request-timeout'
import { t } from './i18n'
import './public-rooms.css'

const labels = { waiting: 'Chờ người chơi', playing: 'Đang thi đấu', paused: 'Chờ kết nối lại' } as const
function clockText(clock: PublicRoom['config']['clock']) {
  if (clock.kind === 'unlimited') return t('Không giới hạn')
  if (clock.kind === 'per-turn') return t('{s} giây mỗi lượt', { s: clock.durationMs / 1000 })
  const minutes = Math.floor(clock.initialMs / 60000)
  const seconds = Math.floor(clock.initialMs / 1000 % 60)
  return minutes + ':' + String(seconds).padStart(2, '0') + ' + ' + clock.incrementMs / 1000 + ' s'
}

export function PublicRooms({ close, create, join, disabled }: {
  close: () => void
  create: () => void
  join: (code: string, role: 'player' | 'spectator') => void
  disabled: boolean
}) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [rooms, setRooms] = useState<PublicRoom[] | null>()
  const [limit, setLimit] = useState(10)
  useEffect(() => {
    const controller = new AbortController()
    let timer: number
    async function update() {
      try {
        if (document.hidden) return
        const next = await withRequestTimeout(controller.signal, 8000, async signal => {
          const response = await apiFetch('/api/caro/rooms', { signal }, { authenticated: true })
          return response.ok ? publicRoomsSchema.parse(await response.json() as unknown) : null
        })
        if (!controller.signal.aborted) setRooms(next)
      } catch {
        if (!controller.signal.aborted) setRooms(null)
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(update, 4000)
      }
    }
    void update()
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [])

  const needle = query.toLowerCase().trim()
  const results = rooms?.filter(room => (!status || status === room.status) &&
    [room.name, room.code, room.host, t(ruleLabels[room.config.rules.kind]), 'BO' + room.bestOf]
      .some(text => text.toLowerCase().includes(needle)))

  return <Dialog name={t('Phòng công khai')} className="room-directory" close={close}>
    <div className="room-filter">
      <input type="search" placeholder={t('Tên phòng, mã, chủ phòng')} aria-label={t('Tìm phòng')}
        value={query} onChange={e => { setQuery(e.target.value); setLimit(10) }} />
      <select aria-label={t('Trạng thái phòng')} value={status} onChange={e => { setStatus(e.target.value); setLimit(10) }}>
        <option value="">{t('Tất cả phòng')}</option>
        {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
      </select>
    </div>
    {!results?.length && <p role="status">{t(rooms === null ? 'Không tải được sảnh. Đang thử lại…'
      : !rooms ? 'Đang tìm phòng…' : 'Không có phòng phù hợp.')}</p>}
    {results?.slice(0, limit).map(room =>
      <article className="public-room" key={room.code}>
        <div className="public-host" aria-hidden="true">
          {Array.from(room.host)[0]}
          <img src={'/api/caro/rooms/' + room.code + '/avatar'} width={38} height={38} alt="" onError={e => { e.currentTarget.hidden = true }} />
        </div>
        <div>
          <strong>{room.name}</strong> · {room.code}
          <div>{room.host} · {room.elo} Elo</div>
          <small>{t(ruleLabels[room.config.rules.kind])} · {room.config.board.size}×{room.config.board.size} · BO{room.bestOf} · {clockText(room.config.clock)}</small>
          <div>{t(labels[room.status])} · {room.status === 'waiting' ? 1 : 2}/2 · {room.spectators} {t('đang xem')}</div>
        </div>
        <div className="room-join">
          {room.status === 'waiting' && <button type="button" className="primary" disabled={disabled} onClick={() => join(room.code, 'player')}>{t('Vào chơi')}</button>}
          {room.watch && <button type="button" disabled={disabled} onClick={() => join(room.code, 'spectator')}>{t('Xem')}</button>}
        </div>
      </article>)}
    {results && results.length > limit && <button type="button" onClick={() => setLimit(limit + 10)}>{t('Xem thêm')}</button>}
    <button type="button" disabled={disabled} onClick={create}>{t('Tạo phòng công khai')}</button>
  </Dialog>
}
