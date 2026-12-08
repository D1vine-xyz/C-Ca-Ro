import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { t } from './i18n'
import { debugHttp, parseServerOrigin, saveServerOrigin, useServerOrigin } from './mobile-server'

export function ServerSettings() {
  const origin = useServerOrigin()
  const [address, setAddress] = useState(origin ?? '')
  const [notice, setNotice] = useState('')
  const invalid = notice === 'Địa chỉ máy chủ chưa hợp lệ.'
  useEffect(() => setAddress(origin ?? ''), [origin])

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    const next = parseServerOrigin(address)
    if (address.trim() && !next) {
      setNotice('Địa chỉ máy chủ chưa hợp lệ.')
      return
    }
    saveServerOrigin(next)
    setAddress(next ?? '')
    setNotice(next ? 'Đã lưu máy chủ online.' : 'Đã xóa địa chỉ máy chủ.')
  }

  return <form className="form-stack server-settings" noValidate onSubmit={submit}>
    <label>{t('Địa chỉ máy chủ online')}<input type="url" inputMode="url" autoCapitalize="none" autoComplete="url"
      maxLength={256} spellCheck={false} value={address} aria-invalid={invalid || undefined}
      placeholder={debugHttp ? 'http://192.168.1.20:4190' : 'https://caro.example.com'}
      onChange={event => { setAddress(event.target.value); setNotice('') }} /></label>
    <p>{t(debugHttp ? 'Dùng HTTPS hoặc địa chỉ HTTP của máy chủ trong mạng nội bộ.' : 'Nhập địa chỉ HTTPS của máy chủ Caro.')}</p>
    <button type="submit">{t('Lưu máy chủ')}</button>
    {notice && <p className="notice" role={invalid ? 'alert' : 'status'}>{t(notice)}</p>}
  </form>
}
