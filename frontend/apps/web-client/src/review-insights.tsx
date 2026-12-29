import { useEffect, useState } from 'react'
import type { Evaluation, Grade } from '@caro/ai-engine/review'
import type { GameRecord, Seat } from '@caro/shared-types'
import { positionName } from '@caro/ui-kit'
import { apiFetch } from './mobile-server'
import { matchOwnerKey } from './model'
import { saveMistakes } from './review-book'
import { t } from './i18n'
import ReviewWorker from './review.worker.ts?worker'
import './review-insights.css'

export const labels: Record<Grade,string> = {
  opening: 'Khai cuộc', forced: 'Không còn nước đỡ', excellent: 'Xuất sắc', best: 'Tốt nhất', good: 'Tốt',
  inaccurate: 'Thiếu chính xác', mistake: 'Sai lầm', blunder: 'Sai lầm nghiêm trọng', missed: 'Bỏ lỡ chiến thắng',
}
const reasons: Record<Evaluation['reason'],string> = {
  win: 'Nối hàng thắng ngay.', missed: 'Có thể thắng ngay tại {cell}.',
  late: 'Đối phương có thể thắng tại {cell}.', fork: 'Tạo hai đường thắng tại {cell}.',
  block: 'Chặn được nước thắng kế tiếp.', pattern: 'So sánh sức ép sau một lượt đáp.',
  opening: 'Không chấm điểm khai cuộc Swap2.', forced: 'Đối phương có thể thắng tại {cell}.',
}
type Scope = Seat | 'both' | 'spectator'
const mine = (entry: Evaluation, seat: Scope) => seat === 'both' || seat === entry.move.actor

export function useReview(record: GameRecord, seat: Scope, id: string | undefined) {
  const [ratings, setRatings] = useState<Evaluation[]>()
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    setRatings(undefined)
    setProgress(0)
    setError('')
    const owner = matchOwnerKey()
    let worker: Worker | undefined
    let timeout = 0
    let stopped = false
    function stop() {
      stopped = true
      clearTimeout(timeout)
      worker?.terminate()
    }
    function fail() {
      if (stopped) return
      stop()
      setError('Chưa phân tích được ván đấu.')
    }
    try {
      worker = new ReviewWorker()
      worker.onerror = fail
      worker.onmessageerror = fail
      worker.onmessage = ({ data }: MessageEvent<number | Evaluation[]>) => {
        if (stopped) return
        if (typeof data === 'number') { setProgress(data); return }
        stop()
        setRatings(data)
        if (seat === 'spectator' || !owner || matchOwnerKey() !== owner) return
        try { saveMistakes(owner, record, data.filter(entry => mine(entry, seat))) }
        catch { setError('Không lưu được sổ tay trên trình duyệt này.') }
        if (!id || !data.length) return
        void apiFetch(`/api/caro/matches/${id}/review`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ grades: data.map(entry => entry.grade) }),
        }, { authenticated: true }).then(response => {
          if (!response.ok) throw new Error('Review upload failed')
        }).catch(() => setError('Chưa đồng bộ được lượt phân tích.'))
      }
      timeout = window.setTimeout(fail, 60_000)
      worker.postMessage(record)
    } catch { fail() }
    return stop
  }, [record, seat, id, retry])
  return { ratings, progress, error, retry: () => setRetry(value => value + 1) }
}

function Trend({ ratings, selected, choose }: {
  ratings: Evaluation[]; selected: number; choose: (n: number) => void
}) {
  const x = (i: number) => 6 + 588 * i / Math.max(1, ratings.length - 1)
  const y = (score: number) => 40 - Math.sign(score) * 5 * Math.log10(1 + Math.abs(score))
  const label = t('Lợi thế chiến thuật')
  return <div className="review-trend">
    <span aria-hidden="true">X<br/>O</span>
    <svg viewBox="0 0 600 80" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 40H600" stroke="currentColor" strokeDasharray="5 5" opacity=".3" />
      <polyline points={ratings.map((r,i) => x(i) + ',' + y(r.advantage)).join(' ')}
        stroke="currentColor" strokeWidth={2} fill="none" strokeLinejoin="round" />
      <circle cx={x(selected)} cy={y(ratings[selected]!.advantage)} r="5" fill="currentColor" />
    </svg>
    <input type="range" min={0} max={ratings.length - 1} value={selected} aria-label={label}
      aria-valuetext={t('Nước') + ' ' + (selected + 1) + ' · ' + t(labels[ratings[selected]!.grade])}
      onChange={event => choose(event.target.valueAsNumber)} />
  </div>
}

export function ReviewInsights({ analysis, selected, choose, count }: {
  analysis: ReturnType<typeof useReview>; selected: number; choose: (i: number) => void; count: number
}) {
  const { ratings, progress, error, retry } = analysis
  const item = ratings?.[selected]
  const important = ratings?.filter(entry => entry.grade === 'blunder' || entry.grade === 'missed' || entry.grade === 'mistake')
  return <section className="review-insights">
    {error && <p role="alert">{t(error)} <button type="button" onClick={retry}>{t('Thử lại')}</button></p>}
    {!error && !ratings && <p role="status">{t('Đang phân tích')} · {progress} / {count}</p>}
    {ratings && item && <>
      <div className="review-grade">
        <strong>{t(labels[item.grade])}</strong>
        <span>{t(reasons[item.reason], { cell: positionName(item.reply ?? item.alternative ?? item.move) })}</span>
        {item.alternative && <b>{t('AI đề xuất')} · {positionName(item.alternative)}</b>}
      </div>
      <div className="review-trend-label">{t('Lợi thế chiến thuật')} · {t('X phía trên, O phía dưới')}</div>
      <Trend ratings={ratings} selected={selected} choose={choose} />
      {!!important?.length && <div className="review-errors">
        <span>{t('Bước ngoặt')}</span>
        {important.map(({ move, grade }) => <button type="button" key={move.moveIndex}
          title={t(labels[grade])} aria-pressed={selected + 1 === move.moveIndex} onClick={() => choose(move.moveIndex - 1)}>
          {move.moveIndex} · {move.player === 1 ? 'X' : 'O'} {positionName(move)}
        </button>)}
      </div>}
    </>}
  </section>
}
