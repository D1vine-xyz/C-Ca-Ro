import { useEffect, useState } from 'react'
import { Timeline } from '@caro/game-core'
import { themes } from '@caro/ui-kit'
import { t } from './i18n'
import { LanguagePicker } from './language-picker'
import { CaroBrand } from './play-nav'
import './welcome.css'

const coordinates = [
  [7, 7], [7, 8], [8, 6], [6, 7], [6, 8], [10, 4], [9, 7], [7, 6], [9, 6], [8, 8],
  [9, 8], [5, 8], [5, 6], [7, 9], [10, 8], [6, 6], [9, 5], [9, 9], [5, 9],
] as const

const timeline = new Timeline()
coordinates.forEach(([row, col], index) => {
  const placed = timeline.dispatch({ type: 'place', actor: index % 2 === 0 ? 'first' : 'second', row, col, at: index + 1 })
  if (!placed.ok) throw new Error(`Invalid welcome replay at move ${index + 1}`)
})
const { moves, outcome } = timeline.state
const winningLine = outcome?.kind === 'win' ? outcome.line : null
const firstFrame = 8
const axis = Array.from({ length: 15 }, (_, index) => index)
const cell = (index: number) => 44 + index * 30
const grid = Array.from({ length: 16 }, (_, index) => {
  const line = cell(index) - 15
  return `M${line} 29V479 M29 ${line}H479`
}).join(' ')

function WelcomeReplay() {
  const [playing, setPlaying] = useState(true)
  const [count, setCount] = useState(firstFrame)
  const finished = count === moves.length

  useEffect(() => {
    if (!playing) return
    const handle = window.setTimeout(() => setCount(finished ? firstFrame : count + 1), finished ? 2500 : 630)
    return () => window.clearTimeout(handle)
  }, [count, finished, playing])

  function togglePlayback() {
    if (!playing && finished) setCount(firstFrame)
    setPlaying(!playing)
  }

  return <figure className="welcome-replay">
    <svg className="welcome-board" viewBox="0 0 508 508" aria-hidden="true" focusable="false">
      <rect className="welcome-board-bed" x="29" y="29" width="450" height="450" />
      <path className="welcome-grid" d={grid} />
      <g className="welcome-coordinates" textAnchor="middle" dominantBaseline="central">
        {axis.map(index => <g key={index}>
          <text x={cell(index)} y="15">{String.fromCharCode(65 + index)}</text>
          <text x="15" y={cell(index)}>{index + 1}</text>
        </g>)}
      </g>
      {[3, 7, 11].flatMap(row => [3, 7, 11].map(col => <circle key={`${row}-${col}`} className="welcome-star" cx={cell(col)} cy={cell(row)} r="2" />))}
      {finished && winningLine && <line className="welcome-winning-line" stroke={themes.midnight.first}
        x1={cell(winningLine.start.col)} y1={cell(winningLine.start.row)} x2={cell(winningLine.end.col)} y2={cell(winningLine.end.row)} />}
      {moves.slice(0, count).map(({ row, col, player, moveIndex }) => <g key={moveIndex} className="welcome-stone"
        transform={`translate(${cell(col)} ${cell(row)})`}>
        <g className={moveIndex === count && playing ? 'welcome-stone-in' : undefined}
          stroke={player === 1 ? themes.midnight.first : themes.midnight.second}>
          {moveIndex === count && !finished && <rect className="welcome-last-tile" x="-14" y="-14" width="28" height="28" rx="4" />}
          {player === 1 ? <path d="M-7 -7 7 7 M7 -7 -7 7" /> : <circle r="8" />}
        </g>
      </g>)}
    </svg>
    <figcaption>
      <span>{t('Ván minh họa')}</span>
      <button type="button" aria-label={t(playing ? 'Tạm dừng ván minh họa' : 'Phát ván minh họa')}
        title={t(playing ? 'Tạm dừng ván minh họa' : 'Phát ván minh họa')} onClick={togglePlayback}>
        <svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true" fill="currentColor">
          {playing ? <path d="M5 4h3v12H5zm7 0h3v12h-3z" /> : <path d="m6 3 11 7-11 7z" />}
        </svg>
      </button>
    </figcaption>
  </figure>
}

const rules = [
  ['Caro Việt Nam', 'Mặc định, đúng 5 quân liền thắng nếu không bị chặn cả hai đầu. Trong cài đặt ván, bạn có thể cho phép chuỗi dài hơn hoặc tính mép bàn là đầu chặn.'],
  ['Gomoku tự do', 'Nối từ 5 quân trở lên là thắng, kể cả khi hai đầu của hàng bị chặn.'],
  ['Gomoku chuẩn', 'Chỉ đúng 5 quân liền mới thắng. Chuỗi 6 quân trở lên không tính.'],
  ['Swap2', 'Người đầu đặt 2 X và 1 O. Người thứ hai chọn màu hoặc đặt thêm 1 X và 1 O rồi để người đầu chọn. Sau khai cuộc, đúng 5 quân là thắng.'],
] as const

function WelcomeRules() {
  return <section className="welcome-section" id="luat-choi" aria-labelledby="welcome-rules-title">
    <h2 id="welcome-rules-title">{t('Luật chơi')}</h2>
    <p className="welcome-section-intro">{t('Trong ván thường, X đi trước. Hai bên lần lượt đặt quân vào ô trống và tìm cách nối hàng ngang, dọc hoặc chéo.')}</p>
    <div className="welcome-rules">
      {rules.map(([name, description]) => <article key={name}>
        <h3>{t(name)}</h3>
        <p>{t(description)}</p>
      </article>)}
    </div>
  </section>
}

const questions = [
  ['Có cần tài khoản để chơi không?', 'Bạn có thể xem ván minh họa và đọc luật ngay. Khi muốn vào bàn chơi, hãy đăng nhập hoặc tạo tài khoản.'],
  ['Hai người chơi trên cùng một máy thế nào?', 'Mở Ván mới, chọn Hai người cùng máy rồi bấm Bắt đầu ván. Hai bạn thay phiên đặt quân trên cùng thiết bị.'],
  ['Mời bạn vào phòng online bằng cách nào?', 'Chọn Chơi online và tạo phòng, rồi gửi mã phòng, link hoặc mã QR. Hai bạn đăng nhập bằng hai tài khoản và kết nối đến cùng máy chủ. Nếu dùng link Wi-Fi nội bộ, hãy kết nối cùng mạng.'],
  ['Có chơi được trên điện thoại không?', 'Có. Mở Caro Omni bằng trình duyệt trên điện thoại, chạm ô để chọn và xác nhận theo cài đặt chạm.'],
  ['Có thể chơi với bot không?', 'Trong Ván mới, chọn Đấu máy và chọn một trong 5 mức, từ Tập sự đến Đại kiện tướng.'],
  ['Đổi luật cho ván mới ở đâu?', 'Chọn Luật trong hộp Ván mới hoặc khi tạo phòng riêng. Caro Omni có Caro Việt Nam, Gomoku tự do, Gomoku chuẩn và Swap2.'],
] as const

function WelcomeFaq() {
  return <section className="welcome-section" id="hoi-dap" aria-labelledby="welcome-faq-title">
    <h2 id="welcome-faq-title">{t('Câu hỏi thường gặp')}</h2>
    <div className="welcome-faq">
      {questions.map(([question, answer], index) => <details key={question} name="caro-faq" open={index === 0}>
        <summary>
          <span>{t(question)}</span>
          <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
            <path d="M4 10h12" /><path className="welcome-faq-plus" d="M10 4v12" />
          </svg>
        </summary>
        <p>{t(answer)}</p>
      </details>)}
    </div>
  </section>
}

export function WelcomePage() {
  return <div className="welcome-page">
    <header className="welcome-header">
      <CaroBrand />
      <nav aria-label={t('Điều hướng')}>
        <a href="#luat-choi">{t('Luật chơi')}</a>
        <a href="#hoi-dap">{t('Hỏi đáp')}</a>
      </nav>
      <div className="welcome-header-actions">
        <LanguagePicker />
        <a className="welcome-account" href="?play=1&account=1">{t('Tài khoản')}</a>
      </div>
    </header>
    <main>
      <div className="welcome-hero">
        <div className="welcome-copy">
          <h1>{t('Năm quân.')}<br />{t('Một nước hay.')}</h1>
          <p>{t('Rủ bạn bè đấu Caro online hoặc thử sức với 5 mức bot.')}</p>
          <a className="welcome-play" href="?play=1">{t('Chơi ngay')}
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <path d="M4 12h15m-6-6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        </div>
        <WelcomeReplay />
      </div>
      <WelcomeRules />
      <WelcomeFaq />
    </main>
  </div>
}
