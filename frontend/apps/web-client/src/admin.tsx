import { useEffect, useState } from 'react'
import { adminAccessSchema, adminReportSchema, adminResultSchema, playerNameMaxLength } from '@caro/shared-types/online'
import type { AdminReport } from '@caro/shared-types/online'
import { Dialog } from './dialogs'
import { apiFetch } from './mobile-server'
import { t } from './i18n'
import './admin.css'

export function Admin() {
  const [allowed, permit] = useState(false)
  const [open, show] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    void apiFetch('/api/caro/admin/access', { signal }, { authenticated: true }).then(async res => {
      if (!res.ok) return
      const result = adminAccessSchema.parse(await res.json() as unknown)
      if (!signal.aborted) permit(result.allowed)
    }).catch(() => permit(false))
    return () => controller.abort()
  }, [])
  if (!allowed) return null
  return <>
    <button onClick={() => show(true)}>{t('Quản trị')}</button>
    {open && <Report close={() => show(false)} denied={() => permit(false)} />}
  </>
}

function Report({ close, denied }: { close: () => void; denied: () => void }) {
  const [name, setName] = useState('')
  const [query, setQuery] = useState({ q: '', page: 1 })
  const [data, setData] = useState<AdminReport | null>(null)
  const [error, setError] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, refresh] = useState(0)
  const { q, page } = query

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setError(false)
    void apiFetch(`/api/caro/admin?q=${encodeURIComponent(q)}&page=${page}`, { signal }, { authenticated: true })
      .then(async res => {
        if (signal.aborted) return
        if (res.status === 401 || res.status === 403) { denied(); return }
        if (!res.ok) throw new Error('Admin report unavailable')
        const report = adminReportSchema.parse(await res.json() as unknown)
        if (!signal.aborted) setData(report)
      }).catch(() => { if (!signal.aborted) { setData(null); setError(true) } })
    const timer = setTimeout(() => refresh(n => n + 1), 15000)
    return () => { controller.abort(); clearTimeout(timer) }
  }, [query, attempt])

  function search(term: string, number: number) {
    setMessage('')
    setData(null)
    setQuery({ q: term, page: number })
  }
  async function revoke(row: AdminReport['rows'][number]) {
    if (busy || !window.confirm(row.username + ' — ' + t('Đăng xuất trên tất cả thiết bị?'))) return
    setBusy(true)
    setMessage('')
    try {
      const res = await apiFetch('/api/caro/admin/revoke', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: row.id }),
      }, { authenticated: true })
      if (!res.ok) throw new Error('Session revocation failed')
      const result = adminResultSchema.parse(await res.json() as unknown)
      setMessage(row.username + ' · ' + t('Số phiên đã thu hồi') + ' ' + result.revoked)
    } catch { setMessage(t('Không thể cập nhật. Vui lòng thử lại.')) }
    finally { setBusy(false); refresh(n => n + 1) }
  }

  return <Dialog name={t('Quản trị')} close={close} className="admin-panel">
    {data && <dl className="admin-overview">
      <div><dt>{t('Tài khoản')}</dt><dd>{data.users}</dd></div>
      <div><dt>{t('Ván đã lưu')}</dt><dd>{data.games}</dd></div>
      <div><dt>{t('Tài khoản trực tuyến')}</dt><dd>{data.live.players}</dd></div>
      <div><dt>{t('Ván đang đấu')}</dt><dd>{data.live.matches}</dd></div>
      <div><dt>{t('Chờ ghép')}</dt><dd>{data.live.queued}</dd></div>
    </dl>}
    <form className="social-add" onSubmit={e => { e.preventDefault(); search(name.trim(), 1) }}>
      <input type="search" maxLength={playerNameMaxLength} value={name} onChange={e => setName(e.target.value)}
        aria-label={t('Tên người chơi')} placeholder={t('Tên người chơi')} />
      <button className="primary" type="submit">{t('Tìm kiếm')}</button>
    </form>
    {message && <p role="status">{message}</p>}
    {error ? <button onClick={() => refresh(n => n + 1)}>{t('Tải lại danh sách')}</button>
      : !data ? <p role="status">…</p> : !data.rows.length && <p>{t('Không tìm thấy tên này.')}</p>}
    {data?.rows.map(row => <div className="social-row" key={row.id}>
      <div><strong>{row.username}</strong>
        <small>{row.eloRating} Elo · {t('Phiên còn hạn')} {row.sessions}</small>
      </div>
      {row.admin ? <strong>{t('Quản trị')}</strong> :
        <button disabled={busy || !row.sessions} onClick={() => void revoke(row)}>{t('Thu hồi phiên')}</button>}
    </div>)}
    <div className="admin-pages">
      <button disabled={page === 1} onClick={() => search(q, page - 1)}>{t('Trang trước')}</button>
      <span>{page}</span>
      <button disabled={!data?.hasNext} onClick={() => search(q, page + 1)}>{t('Trang sau')}</button>
    </div>
  </Dialog>
}
