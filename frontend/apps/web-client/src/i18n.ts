import { create } from 'zustand'
import { stats } from './locales/stats'
import { achievements } from './locales/achievements'
import { aiReview } from './locales/ai-review'
import { daily } from './locales/daily'
import { series } from './locales/series'
import { turnTables } from './locales/turn-tables'
import { account } from './locales/account'
import { online } from './locales/online'
import { challenge } from './locales/challenge'
import { review } from './locales/review'
import { gameErrors } from './locales/gameErrors'
import { board } from './locales/board'
import { welcomeHelp } from './locales/welcome-help'
import type { Translations } from './locales/types'

export const languages = { vi: 'Tiếng Việt', en: 'English', ja: '日本語', fr: 'Français', de: 'Deutsch', 'zh-CN': '简体中文' } as const
type Locale = keyof typeof languages
const columns = { en: 0, ja: 1, fr: 2, de: 3, 'zh-CN': 4 } as const
const messages: Readonly<Record<string, Translations>> = { ...board, ...gameErrors, ...review, ...challenge, ...online, ...account, ...welcomeHelp, ...turnTables, ...series, ...daily, ...aiReview, ...achievements, ...stats }
const storageKey = 'caro-language'
const valid = (value: string | null): value is Locale => value !== null && Object.hasOwn(languages, value)
function initialLocale(): Locale {
  try {
    const value = localStorage.getItem(storageKey)
    if (valid(value)) return value
  } catch { /* Storage may be disabled in private browsing. */ }
  return 'vi'
}
export const useLocale = create<Locale>(() => initialLocale())

export function setLocale(value: string): void {
  if (!valid(value)) return
  useLocale.setState(value, true)
  try { localStorage.setItem(storageKey, value) } catch { /* Keep the selection for this page. */ }
}

export function t(message: string, values?: Readonly<Record<string, string | number>>): string {
  const lang = useLocale.getState()
  const localized = lang === 'vi' || !Object.hasOwn(messages, message) ? message : messages[message]![columns[lang]]
  return values ? localized.replace(/\{(\w+)\}/g, (original: string, name: string) => String(values[name] ?? original)) : localized
}
