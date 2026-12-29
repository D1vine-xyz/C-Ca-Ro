import { useEffect, useState } from 'react'
import { Timeline } from '@caro/game-core'
import { historyPageSchema } from '@caro/shared-types/online'
import type { HistoryItem, HistoryPage } from '@caro/shared-types/online'
import { t, useLocale } from './i18n'
import { apiFetch } from './mobile-server'
import { BoardCanvas } from './board-canvas'
import { TurnTablesEntry } from './turn-tables'
import { TurnShare } from './challenge'
import { Dialog } from './dialogs'
import { useMatch } from './model'
import { PostgameReview, suggestedMove } from './postgame-review'
import type { ReviewStart } from './postgame-review'

const labels = { win: 'Bạn thắng', loss: 'Đối thủ thắng', draw: 'Ván hòa', abandoned: 'Ván đã hủy' }
const ignore = () => undefined
const empty = [] as const

function BoardReplay({ timeline, item }: { timeline: Timeline; item: HistoryItem }) {
  const [review, setReview] = useState<ReviewStart>()
  const [game, setGame] = useState(timeline.state)
  const theme = useMatch(model => model.theme)
  return <div className="history-replay">
    <BoardCanvas game={game} theme={theme} round={0} enabled={false} confirmTouch={false} aim={null}
      hints={empty} heatmap={empty} onAim={ignore} onMove={ignore} />
    <label>{t('Bước {n} / {total}', { n: timeline.index, total: timeline.length })}
      <input type="range" aria-label={t('Tua biên bản')} min={0} max={timeline.length} value={timeline.index}
        disabled={!timeline.length} onChange={event => setGame(timeline.seek(event.target.valueAsNumber))} />
    </label>
    <TurnTablesEntry record={timeline.history()} renderShare={prefix => <TurnShare prefix={prefix} />} />
    <button type="button" onClick={() => {
      const record = timeline.history()
      const final = Timeline.fromRecord(record).state
      setReview({ record, initialMove: suggestedMove(final, item.seat) })
    }}>{t('Phân tích AI')}</button>
    {review && <PostgameReview {...review} matchId={item.id} seat={item.seat ?? 'spectator'} difficulty="tactical"
      close={() => setReview(undefined)} />}
  </div>
}

export function MatchHistory({ close }: { close: () => void }) {
  const locale = useLocale()
  const [pages, setPages] = useState<string[]>([])
  const [page, setPage] = useState<HistoryPage | null>(null)
  const [selected, setSelected] = useState<HistoryItem | null>(null)
  const [timeline, setTimeline] = useState<Timeline | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const before = pages.at(-1)

  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    setTimeline(null)
    if (!selected) setPage(null)
    const suffix = selected ? '/' + selected.id : before ? '?before=' + before : ''
    void apiFetch(`/api/caro/matches${suffix}`, { signal: controller.signal }, { authenticated: true })
      .then(async response => {
        if (!response.ok) throw new Error('History request failed')
        const data: unknown = await response.json()
        if (controller.signal.aborted) return
        if (selected) setTimeline(Timeline.fromRecord(data))
        else setPage(historyPageSchema.parse(data))
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [before, selected, attempt])

  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' })
  return <Dialog name={t('Lịch sử đấu')} close={close} className="match-history">
    {selected && <div className="history-heading">
      <button type="button" onClick={() => setSelected(null)}>← {t('Danh sách ván')}</button>
      <b>{selected.opponent} · {t(labels[selected.outcome])}</b>
    </div>}
    {failed ? <div role="alert">
      <p>{t('Không tải được lịch sử đấu.')}</p>
      <button type="button" onClick={() => setAttempt(value => value + 1)}>{t('Tải lại')}</button>
    </div> : selected && timeline ? <BoardReplay timeline={timeline} item={selected} /> : !selected && page ? <>
      {!page.items.length && <p>{t('Bạn chưa hoàn thành ván online nào.')}</p>}
      <ul className="history-results">{page.items.map(item => <li key={item.id}>
        <button type="button" onClick={() => setSelected(item)}>
          <strong>{item.opponent}</strong><span>{t(labels[item.outcome])}</span>
          <time dateTime={item.endedAt}>{dates.format(Date.parse(item.endedAt))}</time>
          <small>{item.mode === 'ranked' ? (item.delta > 0 ? '+' : '') + item.delta + ' Elo' : t('Phòng riêng')}</small>
        </button>
      </li>)}</ul>
      <div className="actions">
        {!!before && <button type="button" onClick={() => setPages(pages.slice(0, -1))}>{t('Ván mới hơn')}</button>}
        {page.next && <button type="button" onClick={() => setPages([...pages, page.next!])}>{t('Ván cũ hơn')}</button>}
      </div>
    </> : <p role="status">{t('Đang tải ván cờ')}…</p>}
  </Dialog>
}
