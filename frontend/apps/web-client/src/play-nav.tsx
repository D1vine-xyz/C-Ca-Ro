import { t } from './i18n'
import { LanguagePicker } from './language-picker'
import type { ReactNode } from 'react'
import { AccountLink } from './site-links'

const icons = {
  board: <><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M9 3v18m6-18v18M3 9h18M3 15h18" /></>,
  online: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-2a6 6 0 0 1 12 0v2m0-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 4 5" /></>,
  settings: <><path d="M3 7h8m4 0h6M3 17h3m4 0h11" /><circle cx="13" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>,
}

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>
}

interface Props {
  online?: boolean
  switchScreen?: (() => void) | undefined
  settings?: (() => void) | undefined
  account?: boolean
  children?: ReactNode
}

export function CaroBrand() {
  return <div className="play-brand" aria-label="Caro Omni">
    <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
      <rect x="1" y="1" width="34" height="34" rx="9" fill="currentColor" />
      <g stroke="#111" fill="none" strokeWidth="2.2" strokeLinecap="round">
        <path d="m9 9 6 6m0-6-6 6m12 12 6 6m0-6-6 6" /><circle cx="23.5" cy="11.5" r="3.5" />
        <circle cx="12.5" cy="23.5" r="3.5" />
      </g>
    </svg><span>Caro <b>Omni</b></span>
  </div>
}

export function PlayNav({ online = false, switchScreen, settings, account, children }: Props) {
  return <nav className="play-nav" aria-label={t("Điều hướng")}>
    <CaroBrand />
    <div className="nav-modes">
      {online ? <button onClick={switchScreen} type="button"><Icon name="board" />{t("Bàn cờ")}</button>
        : <span aria-current="page"><Icon name="board" />{t("Bàn cờ")}</span>}
      {online ? <span aria-current="page"><Icon name="online" />{t("Chơi online")}</span>
        : switchScreen && <button type="button" onClick={switchScreen}><Icon name="online" />{t("Chơi online")}</button>}
    </div>
    <div className="nav-utilities">
      {children}
      <LanguagePicker />
      {settings && <button type="button" onClick={settings} title={t("Cài đặt")} aria-label={t("Cài đặt")}><Icon name="settings" /><span>{t("Cài đặt")}</span></button>}
      {account && <AccountLink />}
    </div>
  </nav>
}
