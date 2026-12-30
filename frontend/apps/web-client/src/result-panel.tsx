import { useEffect, useId, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { GameState } from '@caro/game-core'
import type { RoomResult } from '@caro/shared-types/online'
import { positionName } from '@caro/ui-kit'
import { t } from './i18n'
import { playVictory } from './audio'
import { recapImage } from './match-recap'
import { useMatch } from './model'
import './result-panel.css'

// Only a live transition should celebrate. Restoring a saved board or receiving
// another snapshot for the same result must not interrupt the player again.
export function useResultPanel(ready: boolean, finished: boolean) {
  const [stage, setStage] = useState<'idle' | 'waiting' | 'auto' | 'manual' | 'closed'>('idle')
  const playing = useRef(false)
  useEffect(() => {
    if (!ready || !finished) {
      playing.current = ready
      setStage('idle')
    } else if (playing.current) {
      playing.current = false
      setStage(current => current === 'idle' ? 'waiting' : current)
    }
  }, [ready, finished])
  useEffect(() => {
    if (stage !== 'waiting') return
    const timer = setTimeout(() => setStage('auto'), 650)
    return () => clearTimeout(timer)
  }, [stage])
  return {
    visible: ready && finished && (stage === 'auto' || stage === 'manual'),
    automatic: stage === 'auto',
    show: () => setStage('manual'),
    close: () => setStage('closed'),
  }
}

type Kind = 'won' | 'lost' | 'draw' | 'void'

function reasonText(reason: RoomResult['reason'], kind: Kind, game: GameState): string {
  switch (reason) {
    case 'five': return t('{n} quân liên tiếp', { n: game.outcome?.kind === 'win' ? game.outcome.line?.length ?? 5 : 5 })
    case 'resign': return t(kind === 'won' ? 'Đối thủ đầu hàng' : 'Bạn đã đầu hàng')
    case 'disconnect': return t('Hết thời gian kết nối lại')
    case 'timeout': return t('Hết giờ')
    case 'full': return t('Bàn cờ đã đầy')
    case 'agreement': return t('Hai bên đồng ý hòa')
    case 'abandoned': return t('Không tính Elo')
  }
}

function Emblem({ kind }: { kind: Kind }) {
  const id = useId()
  if (kind !== 'won') return <svg className="result-icon" viewBox="0 0 160 100" aria-hidden="true">
    <circle cx="80" cy="50" r="44" fill="#f3f3f3" />
    <circle cx="80" cy="50" r="36" fill="#fff" stroke="#dedede" strokeWidth="2" />
    <g fill="none" stroke="#333" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
      {kind === 'draw' ? <path d="M66 44h28M66 56h28" /> :
        <path d="M67 69V32c11-7 14 7 29 1v19c-13 6-18-7-29-1" />}
    </g>
  </svg>
  return <svg className="result-icon" viewBox="0 0 160 100" aria-hidden="true">
    <defs>
      <linearGradient id={id}>
        <stop stopColor="#e6a12a"/><stop offset=".32" stopColor="#ffdf82"/>
        <stop offset=".65" stopColor="#ffc54c"/><stop offset="1" stopColor="#cd8115"/>
      </linearGradient>
    </defs>
    <circle cx="80" cy="49" r="47" fill="#fff4d7"/>
    <g fill="#e8ac34">
      <path d="M24 11q0 10-9 10 9 0 9 10 0-10 9-10-9 0-9-10M138 46q0 10-9 10 9 0 9 10 0-10 9-10-9 0-9-10"/>
      <circle cx="35" cy="73" r="3"/><circle cx="128" cy="15" r="2.5"/>
    </g>
    <g stroke="#a96511" strokeWidth="2.4" strokeLinejoin="round">
      <path d="M58 27H41Q42 53 63 54M102 27h17q-1 26-22 27" fill="none" strokeWidth="5"/>
      <path d="M74 56q3 15-8 17v4h28v-4q-11-2-8-17" fill="#e9a52a"/>
      <path d="M54 19h52q-1 43-26 43T54 19Z" fill={`url(#${id})`}/>
      <rect x="51" y="15" width="58" height="8" rx="4" fill="#ffda70"/>
    </g>
    <path fill="#fff9e9" d="m80 28 3.6 7.3 8.1 1.2-5.9 5.7 1.4 8-7.2-3.8-7.2 3.8 1.4-8-5.9-5.7 8.1-1.2Z"/>
    <rect x="60" y="75" width="40" height="12" rx="3" fill="#332a20"/>
    <rect x="71" y="79" width="18" height="4" rx="1" fill="#ffd46e"/>
  </svg>
}

function Confetti() {
  return <div className="result-confetti" aria-hidden="true">
    {Array.from({ length: 32 }, (_, i) => <i key={i} style={{
      left: (i * 37 % 100) + '%',
      animationDelay: (i * 71 % 420) + 'ms',
      animationDuration: (1150 + i * 43 % 580) + 'ms',
      '--sway': ((i * 23 % 85) - 42) + 'px',
    } as CSSProperties} />)}
  </div>
}

export function ResultPanel({ panel, title, game, kind, reason, sound, children, rating, secondary, players, avatars, startedAt, finishedAt }: {
  finishedAt?: number | undefined
  startedAt?: number
  players?: readonly { username: string }[]
  avatars?: readonly (string | null | undefined)[]
  panel: ReturnType<typeof useResultPanel>; title: string; game: GameState; kind: Kind
  reason: RoomResult['reason']; sound: boolean; children: ReactNode; rating?: ReactNode; secondary?: ReactNode
}) {
  const node = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const [exportFailed, setExportFailed] = useState(false)
  function download() {
    try {
      const link = document.createElement('a')
      link.download = 'caro-omni.png'
      link.href = recapImage(game, useMatch.getState().theme, title)
      link.click()
      setExportFailed(false)
    } catch {
      setExportFailed(true)
    }
  }
  const latest = game.moves.at(-1)
  const seconds = startedAt === undefined ? null : Math.max(0, Math.floor(((finishedAt ?? game.lastEventAt) - startedAt) / 1000))
  const celebrate = panel.automatic && kind === 'won'
  useEffect(() => {
    const dialog = node.current!
    dialog.showModal()
    const chime = celebrate && sound ? setTimeout(playVictory, 40) : undefined
    return () => { clearTimeout(chime); dialog.close() }
  }, [celebrate, sound])
  return <dialog ref={node} className="result-panel" aria-labelledby={heading}
    onCancel={e => { e.preventDefault(); panel.close() }}>
    <div className="result-body">
      <button type="button" className="result-close" onClick={panel.close} aria-label={t('Đóng')}>×</button>
      <Emblem kind={kind} />
      <h2 id={heading}>{title}</h2>
      <p className="result-reason">{reasonText(reason, kind, game)}</p>
      {players && <p className="result-players">{players.map(({ username }, i) =>
        <span key={i}><b aria-hidden="true">{avatars?.[i] ? <img src={avatars[i]} alt="" /> : Array.from(username)[0]}</b>{username}</span>)}</p>}
      <dl className="result-summary">
        <div><dt>{t('Số nước')}</dt><dd>{game.moves.length}</dd></div>
        {seconds !== null && <div><dt>{t('Thời gian')}</dt><dd>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</dd></div>}
        {latest && <div><dt>{t(reason === 'five' ? 'Nước thắng' : 'Nước cuối')}</dt>
          <dd><span className={'stone-token ' + (latest.player === 1 ? 'x' : 'o')}>{latest.player === 1 ? '×' : '○'}</span>{positionName(latest)}</dd></div>}
        {rating && <div><dt>{t('Thay đổi Elo')}</dt><dd aria-live="polite">{rating}</dd></div>}
      </dl>
      <div className="result-buttons">{children}</div>
      <div className="result-links">
        <button type="button" onClick={panel.close}>{t('Xem bàn cờ')}</button>
        <button type="button" onClick={download}>{t('Tải ảnh PNG')}</button>
        {secondary}
      </div>
      {exportFailed && <p role="alert">{t('Trình duyệt chưa xuất được ảnh bàn cờ.')}</p>}
      {celebrate && <Confetti />}
    </div>
  </dialog>
}
