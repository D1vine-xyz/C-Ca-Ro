import { t } from './i18n'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { difficulties } from '@caro/ai-engine'
import type { Difficulty } from '@caro/ai-engine'
import type { BoardSize, GameConfig } from '@caro/shared-types'
import { classicThemes, drawThemePreview, legendThemes, seasonalThemes, themes } from '@caro/ui-kit'
import type { ThemeName } from '@caro/ui-kit'
import { unlockAudio } from './audio'
import { preferences, useMatch } from './model'
import type { MatchSetup, Mode } from './model'
import { nativeApp } from './mobile-server'
import { ServerSettings } from './server-settings'

export const difficultyLabels: Record<Difficulty, string> = {
  novice: 'Tập sự', casual: 'Nghiệp dư', tactical: 'Chiến thuật', master: 'Cao thủ', grandmaster: 'Đại kiện tướng',
}
const difficultyNotes: Record<Difficulty, string> = {
  novice: 'Để tập nối quân. Máy ưu tiên các hàng ngắn và dễ bỏ lỡ bẫy.',
  casual: 'Để luyện phòng thủ. Máy biết chặn ba thông và bốn quân.',
  tactical: 'Để luyện nước đôi. Máy tìm cách tạo hai đường thắng hoặc ép bạn phải chặn.',
  master: 'Đối thủ mạnh để luyện đấu giải. Máy đọc thế cờ và tìm chuỗi ép thắng.',
  grandmaster: 'Thử thách cao nhất. Máy dành nhiều thời gian nhất để xét các biến tấn công và phòng thủ.',
}
export const ruleLabels: Record<GameConfig['rules']['kind'], string> = {
  'caro-vietnamese': 'Caro Việt Nam', freestyle: 'Gomoku tự do', standard: 'Gomoku chuẩn', swap2: 'Swap2',
}

export function Dialog({ name, close, children, className }: { name: string; close: () => void; children: ReactNode; className?: string }) {
  const node = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = node.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog className={className} ref={node} aria-label={name} onCancel={(event) => { event.stopPropagation(); event.preventDefault(); close() }}>
    <header className="dialog-head"><h2>{name}</h2><button type="button" onClick={close} aria-label={t("Đóng")}>×</button></header>
    {children}
  </dialog>
}

export function SetupDialog({ current, close, accept }: {
  current: MatchSetup; close: () => void; accept: (setup: MatchSetup) => void;
}) {
  const [mode, setMode] = useState(current.mode)
  const [rules, setRules] = useState(current.config.rules.kind)
  const [size, setSize] = useState<BoardSize | 'expanding'>(current.config.board.kind === 'expanding' ? 'expanding' : current.config.board.size)
  const [clock, setClock] = useState(current.config.clock.kind)
  const [difficulty, setDifficulty] = useState(current.difficulty)
  const [overline, setOverline] = useState(current.config.rules.kind === 'caro-vietnamese' && current.config.rules.overline)
  const [edgeBlocks, setEdgeBlocks] = useState(current.config.rules.kind === 'caro-vietnamese' && current.config.rules.edgeBlocks)
  const [randomMove, setRandomMove] = useState(current.config.clock.kind === 'per-turn' && current.config.clock.onTimeout === 'random-move')
  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    const config: GameConfig = {
      board: size === 'expanding' ? { kind: 'expanding', size: 15 } : { kind: 'fixed', size },
      rules: rules === 'caro-vietnamese'
        ? { kind: rules, edgeBlocks, overline } : { kind: rules },
      clock: clock === 'fischer' ? { kind: clock, initialMs: 300_000, incrementMs: 5000 }
        : clock === 'per-turn' ? { kind: clock, durationMs: 30_000, onTimeout: randomMove ? 'random-move' : 'lose' }
          : { kind: 'unlimited' },
      randomSeed: crypto.getRandomValues(new Uint32Array(1))[0]!,
    }
    accept({ config, mode, difficulty })
  }
  return <Dialog name={t("Ván mới")} close={close}>
    <form onSubmit={submit} className="form-stack">
      <label>{t("Chế độ")}<select value={mode} onChange={(event) => setMode(event.target.value as Mode)}>
        <option value="local">{t("Hai người cùng máy")}</option><option value="ai">{t("Đấu máy")}</option>
      </select></label>
      {mode === 'ai' && <label>{t("Độ khó")}<select aria-describedby="difficulty-note" value={difficulty} onChange={(event) => setDifficulty(event.target.value as Difficulty)}>
        {difficulties.map((level) => <option key={level} value={level}>{t(difficultyLabels[level])}</option>)}
      </select></label>}
      {mode === 'ai' && <small id="difficulty-note">{t(difficultyNotes[difficulty])}</small>}
      <div className="form-pair">
        <label>{t("Luật")}<select value={rules} onChange={(event) => setRules(event.target.value as GameConfig['rules']['kind'])}>
          {Object.entries(ruleLabels).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
        </select></label>
        <label>{t("Bàn cờ")}<select value={size} onChange={(event) => setSize(event.target.value === 'expanding' ? 'expanding' : Number(event.target.value) as BoardSize)}>
          {[15, 19, 20].map((side) => <option key={side} value={side}>{side} × {side}</option>)}
          <option value="expanding">{t("Tự mở rộng")}</option>
        </select></label>
      </div>
      {rules === 'caro-vietnamese' && <div className="check-list">
        <label><input type="checkbox" checked={overline} onChange={(event) => setOverline(event.target.checked)} /> {t("Chuỗi dài hơn 5 được tính")}</label>
        <label><input type="checkbox" checked={edgeBlocks} onChange={(event) => setEdgeBlocks(event.target.checked)} /> {t("Mép bàn tính là đầu bị chặn")}</label>
      </div>}
      <label>{t("Đồng hồ")}<select value={clock} onChange={(event) => setClock(event.target.value as GameConfig['clock']['kind'])}>
        <option value="unlimited">{t("Không giới hạn")}</option><option value="fischer">{t("5 phút + 5 giây mỗi nước")}</option>
        <option value="per-turn">{t("30 giây mỗi lượt")}</option>
      </select></label>
      {clock === 'per-turn' && <div className="check-list"><label><input type="checkbox" checked={randomMove} onChange={(event) => setRandomMove(event.target.checked)} /> {t("Tự đánh khi hết giờ")}</label></div>}
      <button type="submit" className="primary">{t("Bắt đầu ván")}</button>
    </form>
  </Dialog>
}

function ThemePreview({ name }: { name: ThemeName }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => { if (canvas.current) drawThemePreview(canvas.current, themes[name]) }, [name])
  return <canvas ref={canvas} width={240} height={120} aria-hidden="true" />
}

function ThemeOptions({ names, active, choose }: {
  names: readonly ThemeName[]; active: ThemeName; choose: (theme: ThemeName) => void;
}) {
  return <div className="theme-list">
    {names.map((name) => {
      const palette = themes[name]
      return <button type="button" key={name} aria-pressed={name === active} onClick={() => choose(name)}>
        <ThemePreview name={name} />
        <span className="theme-caption">{t(palette.label)}{active === name && <i aria-hidden="true">✓</i>}</span>
      </button>
    })}
  </div>
}

export function SettingsDialog({ close, allowServerChange = true }: { close: () => void; allowServerChange?: boolean }) {
  const { theme, sound, confirmTouch } = useMatch()
  function choose(theme: ThemeName) { preferences({ theme }) }
  return <Dialog className="settings-dialog" name={t("Cài đặt")} close={close}>
    <div className="form-stack">
      <fieldset><legend>{t("Truyền thuyết")}</legend><ThemeOptions names={legendThemes} active={theme} choose={choose} /></fieldset>
      <fieldset><legend>{t("Chủ đề cổ điển")}</legend><ThemeOptions names={classicThemes} active={theme} choose={choose} /></fieldset>
      <fieldset><legend>{t("Chủ đề theo mùa")}</legend><ThemeOptions names={seasonalThemes} active={theme} choose={choose} /></fieldset>
      <div className="check-list">
        <label><input type="checkbox" checked={sound} onChange={(event) => {
          if (event.target.checked) unlockAudio()
          preferences({ sound: event.target.checked })
        }} /> {t("Âm thanh đặt quân và chiến thắng")}</label>
        <label><input type="checkbox" checked={confirmTouch} onChange={(event) => preferences({ confirmTouch: event.target.checked })} /> {t("Chạm hai bước trên màn hình cảm ứng")}</label>
      </div>
      {nativeApp && allowServerChange && <ServerSettings />}
    </div>
  </Dialog>
}
