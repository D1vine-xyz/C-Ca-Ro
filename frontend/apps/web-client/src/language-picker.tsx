import { languages, setLocale, t, useLocale } from './i18n'

export function LanguagePicker() {
  const current = useLocale()
  return <label className="language-picker" title={t('Ngôn ngữ')}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6">
      <circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18" />
    </svg>
    <span aria-hidden="true">{languages[current]}</span>
    <select aria-label={t('Ngôn ngữ')} value={current} onChange={event => setLocale(event.target.value)}>
      {Object.entries(languages).map(([value, name]) => <option key={value} value={value} lang={value}>{name}</option>)}
    </select>
  </label>
}
