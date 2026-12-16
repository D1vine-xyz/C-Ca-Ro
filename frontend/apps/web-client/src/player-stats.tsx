import { useEffect, useState } from 'react'
import { playerStatsSchema } from '@caro/shared-types/online'
import type { Guest, PlayerStats } from '@caro/shared-types/online'
import { Dialog } from './dialogs'
import { apiFetch } from './mobile-server'
import { t, useLocale } from './i18n'

export function PlayerStatsDialog({ player, close }: { player: Guest; close: () => void }) {
  const [mode, setMode] = useState('all')
  const [period, setPeriod] = useState('all')
  const [stats, setStats] = useState<PlayerStats | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const locale = useLocale()
  useEffect(() => {
    const controller = new AbortController()
    setStats(null)
    setFailed(false)
    void apiFetch(`/api/caro/stats?mode=${mode}&period=${period}`, { signal: controller.signal }, { authenticated: true })
      .then(async response => {
        if (!response.ok) throw new Error('Stats unavailable')
        const result = playerStatsSchema.parse(await response.json() as unknown)
        if (!controller.signal.aborted) setStats(result)
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [player.id, mode, period, attempt])

  const total = stats ? stats.wins + stats.losses + stats.draws : 0
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 })
  const outcomes = [t('Thắng'), t('Hòa'), t('Thua')]
  return <Dialog name={t('Thành tích')} close={close}>
    <div className="stats-filters">
      <select aria-label={t('Chế độ')} value={mode} onChange={e => setMode(e.target.value)}>
        <option value="all">{t('Tất cả ván')}</option><option value="ranked">{t('Xếp hạng')}</option>
        <option value="private">{t('Phòng riêng')}</option>
      </select>
      <select aria-label={t('Thời gian thống kê')} value={period} onChange={e => setPeriod(e.target.value)}>
        <option value="all">{t('Toàn thời gian')}</option><option value="30">{t('30 ngày qua')}</option>
      </select>
    </div>
    {failed ? <div role="alert">{t('Không tải được thành tích.')} <button type="button"
      onClick={() => retry(value => value + 1)}>{t('Tải lại')}</button></div>
      : !stats ? <p role="status">{t('Đang tải ván cờ')}…</p>
      : !total ? <p role="status">{t('Chưa có ván phù hợp.')}</p> : <>
        <div className="stat-summary"><div>{t('Tỉ lệ thắng')}<b>{percent.format(stats.wins / total)}</b></div>
          <strong>{player.eloRating} Elo</strong></div>
        <div className="stat-ratio" aria-hidden="true">{[stats.wins, stats.draws, stats.losses].map((n, i) =>
          <i key={i} style={{ flexGrow: n }} />)}</div>
        <dl className="stat-totals">{[stats.wins, stats.draws, stats.losses].map((n, i) =>
          <div key={i}><dt>{outcomes[i]}</dt><dd>{n}</dd></div>)}</dl>
        <dl className="network-details">
          <dt>{t('Chuỗi thắng')}</dt><dd>{stats.streak}</dd>
          <dt>{t('Kỷ lục thắng liên tiếp')}</dt><dd>{stats.best}</dd>
          {mode !== 'private' && <><dt>{t('Thay đổi Elo')}</dt><dd>{stats.delta > 0 && '+'}{stats.delta}</dd></>}
        </dl>
        <p>{t('Gần đây · mới nhất trước')}</p>
        <ol className="stat-form">{[...stats.recent].map((code, i) => {
          const label = outcomes['WDL'.indexOf(code)]!
          return <li key={i} data-result={code} title={label} aria-label={label}>{code === 'W' ? '✓' : code === 'D' ? '=' : '×'}</li>
        })}</ol>
      </>}
  </Dialog>
}
