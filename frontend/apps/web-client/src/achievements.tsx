import { useEffect, useRef, useState } from 'react'
import type { z } from 'zod'
import { achievementSchema, equipSchema } from '@caro/shared-types'
import { accountAvatarSchema } from '@caro/shared-types/online'
import { Dialog } from './dialogs'
import { t, useLocale } from './i18n'
import { apiFetch } from './mobile-server'
import './achievements.css'

type Collection = z.infer<typeof achievementSchema>
type Equipment = z.infer<typeof equipSchema>
const labels = {
  first: ['Khởi đầu', 'Thắng online'],
  streak: ['Bất bại', 'Chuỗi thắng xếp hạng'],
  puzzles: ['Chiến thuật gia', 'Giải thế cờ hằng ngày'],
  analyst: ['Nhà phân tích', 'Phân tích ván online'],
  duels: ['Bậc thầy Đảo thế', 'Giải đúng Đảo thế với bạn bè'],
  days: ['Kiên trì', 'Số ngày chơi liên tiếp'],
  games: ['Kỳ thủ', 'Ván online đã hoàn thành'],
  elo: ['Huyền thoại', 'Elo cao nhất'],
} as const

function CollectionView() {
  const [items, setItems] = useState<Collection>()
  const [avatar, setAvatar] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(true)
  const pending = useRef<AbortController | null>(null)

  async function update(equipment?: Equipment) {
    pending.current?.abort()
    const job = new AbortController()
    pending.current = job
    setFailed(false)
    setBusy(true)
    const timeout = window.setTimeout(() => job.abort(), 12000)
    try {
      const init = equipment ? { method: 'PATCH', body: JSON.stringify(equipment), headers: { 'Content-Type': 'application/json' } } : {}
      const response = await apiFetch('/api/caro/achievements', { ...init, signal: job.signal }, { authenticated: true })
      if (!response.ok) throw Error('Achievements unavailable')
      const items = achievementSchema.parse(await response.json() as unknown)
      if (pending.current === job) setItems(items)
    } catch {
      if (pending.current === job) setFailed(true)
    } finally {
      window.clearTimeout(timeout)
      if (pending.current === job) { pending.current = null; setBusy(false) }
    }
  }
  useEffect(() => {
    void update()
    const controller = new AbortController()
    void apiFetch('/api/caro/auth/avatar', { signal: controller.signal }, { authenticated: true })
      .then(async response => {
        const image = accountAvatarSchema.parse(await response.json() as unknown)
        if (!controller.signal.aborted) setAvatar(image.avatar)
      }).catch(() => { if (!controller.signal.aborted) setAvatar(null) })
    return () => {
      controller.abort()
      pending.current?.abort()
      pending.current = null
    }
  }, [])
  return <>
    {failed && <p role="alert">{items ? t('Chưa lưu được thay đổi.') : t('Không thể kết nối.')}
      {' '}<button type="button" onClick={() => void update()}>{t('Thử lại')}</button></p>}
    {!items && busy && <p role="status">{t('Đang kiểm tra…')}</p>}
    {items && <>
      <div className="award-profile" aria-live="polite">
        <div className="award-frame" data-frame={items.frame}>
          {avatar ? <img alt="" src={avatar}/> : Array.from(items.username)[0]?.toUpperCase()}
        </div>
        <div><strong>{items.username}</strong>{items.title && <p>{t(labels[items.title][0])}</p>}</div>
        <b>{items.awards.filter(entry => entry.unlocked).length} / {items.awards.length}</b>
      </div>
      <div className="award-list" aria-busy={busy}>
        {items.awards.map(({ id, count, target, unlocked }) => {
          const name = t(labels[id][0])
          return <section key={id} aria-label={name}>
            <h3>{unlocked && <span aria-hidden="true">✓ </span>}{name}</h3>
            <p>{t(labels[id][1])}</p>
            <div><progress max={target} value={unlocked ? target : count} aria-label={name}/>
              <span>{count} / {target}</span></div>
            {unlocked && <div>
              {(['title', 'frame'] as const).map(slot => <button key={slot} type="button" disabled={busy}
                aria-pressed={items[slot] === id}
                onClick={() => void update({ title: items.title, frame: items.frame, [slot]: items[slot] === id ? null : id })}>
                {t(slot === 'title' ? 'Danh hiệu' : 'Khung ảnh')}
              </button>)}
            </div>}
          </section>
        })}
      </div>
    </>}
  </>
}

export function Achievements() {
  useLocale()
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" className="turn-entry" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="9" r="7"/><path d="M7 14 5 22l7-3 7 3-2-8M9 9l2 2 4-4"/>
      </svg>{t('Thành tựu')}
    </button>
    {open && <Dialog className="awards-dialog" name={t('Thành tựu')} close={() => setOpen(false)}>
      <CollectionView/>
    </Dialog>}
  </>
}
