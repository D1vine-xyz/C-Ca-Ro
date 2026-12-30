import { useEffect, useState } from 'react'
import { playerStatsSchema } from '@caro/shared-types/online'
import type { Guest, PlayerStats } from '@caro/shared-types/online'
import { Dialog, ruleLabels } from './dialogs'
import { apiFetch } from './mobile-server'
import { t, useLocale } from './i18n'
import './player-stats.css'

function Trend({ stats }: { stats: PlayerStats }) {
  const locale = useLocale()
  const rounds = stats.trend.slice().reverse()
  const first = rounds[0]
  if (!first) return null
  const values = [first.rating - first.delta, ...rounds.map(item => item.rating)]
  const low = Math.min(...values)
  const high = Math.max(...values)
  const coords = values.map((rating, i) => ({
    x: 5 + i * 310 / rounds.length, y: high === low ? 40 : 71 - 62 * (rating - low) / (high - low),
  }))
  const date = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' })
  return <figure className="rating-plot">
    <figcaption><b>{t('Phong độ Elo')} · {rounds.length}</b>
      <span>{t('Elo cao nhất')} {stats.peak}</span></figcaption>
    <svg viewBox="0 0 320 80" role="img" aria-label={t('Phong độ Elo') + ' ' + values.join(' → ')}>
      <path d="M5 9H315 M5 40H315 M5 71H315" stroke="currentColor" opacity=".13" strokeDasharray="3 4"/>
      <polyline points={coords.map(({ x,y }) => x + ',' + y).join(' ')} stroke="currentColor"
        fill="none" strokeLinejoin="round" strokeWidth="2.25"/>
      {coords.map(({x,y}, i) => <circle key={i} cx={x} cy={y} r={i === rounds.length ? 4 : 2.3} fill="currentColor">
        <title>{i ? date.format(new Date(rounds[i-1]!.at)) + ' · ' : ''}{values[i]} Elo</title>
      </circle>)}
    </svg>
    <div><span>{date.format(new Date(first.at))} · {values[0]}</span>
      <span>{date.format(new Date(rounds.at(-1)!.at))} · {values.at(-1)}</span></div>
  </figure>
}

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
        <option value="all">{t('Toàn thời gian')}</option><option value="7">{t('7 ngày qua')}</option><option value="30">{t('30 ngày qua')}</option>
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
          <dt>{t('Tổng thời gian chơi')}</dt>
          <dd>{Math.floor(stats.seconds / 3600)}:{String(Math.floor(stats.seconds / 60) % 60).padStart(2, '0')}:{String(stats.seconds % 60).padStart(2, '0')}</dd>
          <dt>{t('Chuỗi thắng')}</dt><dd>{stats.streak}</dd>
          <dt>{t('Kỷ lục thắng liên tiếp')}</dt><dd>{stats.best}</dd>
          {mode !== 'private' && <><dt>{t('Thay đổi Elo')}</dt><dd>{stats.delta > 0 && '+'}{stats.delta}</dd></>}
        </dl>
        <Trend stats={stats} />
        <p>{t('Gần đây · mới nhất trước')}</p>
        <ol className="stat-form">{[...stats.recent].map((code, i) => {
          const label = outcomes['WDL'.indexOf(code)]!
          return <li key={i} data-result={code} title={label} aria-label={label}>{code === 'W' ? '✓' : code === 'D' ? '=' : '×'}</li>
        })}</ol>
        <h3>{t('Tỉ lệ thắng')}</h3>
        <dl className="network-details">
          {[...stats.sides.map(s => ({ ...s, label: s.stone === 1 ? 'X' : 'O' })),
            ...stats.rules.map(r => ({ ...r, label: t(ruleLabels[r.rule]) }))].map(({ label, wins, total }) =>
              <div key={label} className="stats-split"><dt>{label}</dt><dd>{wins}/{total} · {percent.format(wins / total)}</dd></div>)}
        </dl>
        <details className="player-rivals">
          <summary>{t('Đối đầu gần đây')}</summary>
          <table><thead><tr><th>{t('Đối thủ')}</th>{outcomes.map(label => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>{stats.rivals.map(({username, wins, draws, total}) =>
              <tr key={username}><th scope="row">{username}</th><td>{wins}</td><td>{draws}</td><td>{total-wins-draws}</td></tr>)}</tbody>
          </table>
        </details>
      </>}
  </Dialog>
}
