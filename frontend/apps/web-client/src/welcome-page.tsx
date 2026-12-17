import { useEffect, useState } from 'react'
import { positionName, themeNames, themes } from '@caro/ui-kit'
import { t } from './i18n'
import { LanguagePicker } from './language-picker'
import { CaroBrand } from './play-nav'
import { exampleWin, exampleDefence } from './turn-example'
import './welcome.css'

const { moves, outcome } = exampleWin
const winningLine = outcome?.kind === 'win' ? outcome.line : null
const winningMove = moves.at(-1)!
const defence = exampleDefence.moves.at(-1)!
const frames = [
  ...moves.slice(8, -1).map(move => ({ phase: 'play', count: move.moveIndex, duration: 700 })),
  { phase: 'win', count: moves.length, duration: 2300 },
  { phase: 'rewind', count: defence.moveIndex, duration: 900 },
  { phase: 'rewind', count: defence.moveIndex - 1, duration: 1550 },
  { phase: 'block', count: defence.moveIndex, duration: 2900 },
]
const axis = Array.from({ length: 15 }, (_, index) => index)
const cell = (index: number) => 44 + index * 30
const grid = Array.from({ length: 16 }, (_, index) => {
  const line = cell(index) - 15
  return `M${line} 29V479 M29 ${line}H479`
}).join(' ')

function WelcomeReplay() {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [step, setStep] = useState(0)
  const [themeIndex, setThemeIndex] = useState(0)
  const { phase, count, duration } = frames[reduced ? frames.length - 1 : step]!
  const finished = phase === 'win'
  const line = phase === 'block' ? exampleDefence.moves : moves
  const caption = finished ? t('X thắng tại {cell}', { cell: positionName(winningMove) })
    : phase === 'rewind' ? t('Tua lại trước nước {index}', { index: defence.moveIndex })
    : phase === 'block' ? t('O chặn tại {cell}', { cell: positionName(defence) })
    : t('Ván minh họa')
  const themeName = themeNames[themeIndex] ?? themeNames[0]
  const theme = themes[themeName]

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const changed = () => setReduced(query.matches)
    query.addEventListener('change', changed)
    return () => query.removeEventListener('change', changed)
  }, [])

  useEffect(() => {
    if (reduced) return
    const handle = window.setTimeout(() => setStep((step + 1) % frames.length), duration)
    return () => window.clearTimeout(handle)
  }, [step, duration, reduced])

  useEffect(() => {
    if (reduced) return
    const handle = window.setInterval(() => setThemeIndex(index => (index + 1) % themeNames.length), 1500)
    return () => window.clearInterval(handle)
  }, [reduced])

  return <figure className="welcome-replay" data-theme={themeName} data-phase={phase} style={{ borderColor: theme.border }}
    aria-label={t('X thắng ở K5. Nếu O chặn K5 trước đó, ván cờ sẽ tiếp tục.')}>
    <svg className="welcome-board" viewBox="0 0 508 508" style={{ backgroundColor: theme.base }} aria-hidden="true" focusable="false">
      <rect className="welcome-board-bed" fill={theme.surface?.wash ?? theme.base} x="29" y="29" width="450" height="450" />
      <path className="welcome-grid" stroke={theme.grid} d={grid} />
      <g className="welcome-coordinates" fill={theme.labelColor} textAnchor="middle" dominantBaseline="central">
        {axis.map(index => <g key={index}>
          <text x={cell(index)} y="15">{String.fromCharCode(65 + index)}</text>
          <text x="15" y={cell(index)}>{index + 1}</text>
        </g>)}
      </g>
      {[3, 7, 11].flatMap(row => [3, 7, 11].map(col => <circle key={`${row}-${col}`} className="welcome-star" fill={theme.accent} cx={cell(col)} cy={cell(row)} r="2" />))}
      {finished && winningLine && <line className="welcome-winning-line" stroke={theme.first}
        x1={cell(winningLine.start.col)} y1={cell(winningLine.start.row)} x2={cell(winningLine.end.col)} y2={cell(winningLine.end.row)} />}
      {phase === 'rewind' && count < defence.moveIndex && <rect className="welcome-target" stroke={theme.second}
        x={cell(defence.col) - 13} y={cell(defence.row) - 13} width="26" height="26" rx="5" />}
      {line.slice(0, count).map(({ row, col, player, moveIndex }) => <g key={moveIndex} className="welcome-stone"
        transform={`translate(${cell(col)} ${cell(row)})`}>
        <g className={moveIndex === count && phase !== 'rewind' ? 'welcome-stone-in' : undefined}
          stroke={player === 1 ? theme.first : theme.second}>
          {moveIndex === count && !finished && phase !== 'rewind' &&
            <rect className="welcome-last-tile" x="-14" y="-14" width="28" height="28" rx="4" />}
          {player === 1 ? <path d="M-7 -7 7 7 M7 -7 -7 7" /> : <circle r="8" />}
        </g>
      </g>)}
    </svg>
    <figcaption>
      <span className="welcome-stage">
        <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path d={phase === 'rewind' ? 'M10 3v14L1 10z M19 3v14l-9-7z' :
            phase === 'play' ? 'M5 3v14l12-7z' : 'M1 10l2-2 5 5L17 3l2 2L8 17z'} />
        </svg>
        {caption}
      </span>
      <span className="welcome-theme-name">{t(theme.label)}</span>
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
  ['Mời bạn vào phòng online bằng cách nào?', 'Chọn Chơi online và tạo phòng, rồi gửi link mời hoặc mã phòng. Hai bạn đăng nhập bằng hai tài khoản và kết nối đến cùng máy chủ. Nếu dùng link Wi-Fi nội bộ, hãy kết nối cùng mạng.'],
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
          <p>{t('Đấu Caro với bạn bè hoặc máy. Với Đảo thế, bạn có thể quay lại bước ngoặt và thử một nước khác.')}</p>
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
