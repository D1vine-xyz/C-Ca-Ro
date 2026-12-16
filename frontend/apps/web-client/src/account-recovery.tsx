import { useState } from 'react'
import type { FormEvent } from 'react'
import { recoveryGrantSchema, resetPasswordSchema, successSchema } from '@caro/shared-types/online'
import { Dialog } from './dialogs'
import { t } from './i18n'
import { apiFetch } from './mobile-server'

export function RecoveryDialog({ issue, close }: { issue: boolean; close: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [code, setCode] = useState('')
  const [done, setDone] = useState(false)
  const [show, setShow] = useState(false)
  const [mailNotice, setMailNotice] = useState('')
  const [email, setEmail] = useState('')
  const heading = issue ? t('Mã khôi phục') : t('Quên mật khẩu?')

  async function requestCode() {
    setError('')
    setMailNotice('')
    if (!email.trim()) return setError('Nhập địa chỉ email.')
    setBusy(true)
    try {
      const response = await apiFetch('/api/caro/auth/forgot-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim() }),
      })
      if (response.status === 503) return setMailNotice('Máy chủ chưa bật email. Hãy dùng mã dự phòng đã lưu.')
      if (response.status === 429) return setError('Bạn thử quá nhiều lần. Vui lòng đợi một phút.')
      if (response.status === 400) return setError('Nhập email đầy đủ, ví dụ ban@example.com.')
      if (!response.ok) throw new Error('Mail unavailable')
      successSchema.parse(await response.json() as unknown)
      setMailNotice('Nếu email đã đăng ký, mã sẽ được gửi và có hiệu lực trong 15 phút.')
    } catch { setError('Không liên lạc được với máy chủ tài khoản.') }
    finally { setBusy(false) }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const password = String(fields.get('password'))
    const reset = resetPasswordSchema.safeParse({ email: email.trim(), password, code: fields.get('code') })
    if (!issue && password !== fields.get('confirm')) return setError('Hai mật khẩu chưa khớp.')
    if (!issue && !reset.success) return setError('Kiểm tra email và mã khôi phục gồm 32 ký tự.')
    setBusy(true)
    setError('')
    try {
      const action = issue ? 'recovery-code' : 'reset-password'
      const response = await apiFetch(`/api/caro/auth/${action}`, { method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(issue ? { password } : reset.data) }, { authenticated: issue })
      if (response.status === 429) return setError('Bạn thử quá nhiều lần. Vui lòng đợi một phút.')
      if (!response.ok) {
        if (response.status >= 500) return setError('Máy chủ tài khoản chưa sẵn sàng.')
        return setError(issue ? 'Kiểm tra mật khẩu hiện tại hoặc đăng nhập lại.' : 'Email hoặc mã khôi phục không hợp lệ.')
      }
      const data: unknown = await response.json()
      if (issue) setCode(recoveryGrantSchema.parse(data).code.match(/.{4}/g)!.join('-'))
      else successSchema.parse(data)
      setDone(true)
    } catch { setError('Không liên lạc được với máy chủ tài khoản.') }
    finally { setBusy(false) }
  }

  return <Dialog name={heading} close={() => { if (!busy) close() }} className="recovery-dialog">
    {done ? <div className="auth-form">
      {issue ? <>
        <p role="status">{t('Lưu mã này ở nơi riêng tư. Mã chỉ hiện một lần và chỉ dùng được một lần.')}</p>
        <label>{t('Mã khôi phục')}<textarea rows={2} className="backup-key" readOnly spellCheck={false} value={code} onFocus={e => e.target.select()} /></label>
      </> : <p role="status">{t('Đã đặt lại mật khẩu và đăng xuất các phiên cũ. Hãy đăng nhập lại.')}</p>}
      <button type="button" className="auth-submit" onClick={close}>{issue ? t('Đã lưu mã') : t('Đăng nhập')}</button>
    </div> : <form className="auth-form" onSubmit={event => void submit(event)} aria-busy={busy}>
      {issue ? <p>{t('Tạo mã mới sẽ vô hiệu hóa mã dự phòng trước đó.')}</p> : <>
        <label>{t('Email')}<input required type="email" autoComplete="email" maxLength={254}
          value={email} readOnly={busy} onChange={event => { setEmail(event.target.value); setMailNotice('') }} /></label>
        <button className="auth-link" disabled={busy} type="button" onClick={() => void requestCode()}>{t('Gửi mã qua email')}</button>
        {mailNotice && <small role="status">{t(mailNotice)}</small>}
        <label>{t('Mã khôi phục')}<input required name="code" autoComplete="one-time-code" maxLength={64} spellCheck={false} /></label>
        {!mailNotice && <small>{t('Hoặc dùng mã dự phòng đã lưu trong Tài khoản.')}</small>}
      </>}
      <label>{issue ? t('Mật khẩu hiện tại') : t('Mật khẩu mới')}
        <input name="password" type={show ? 'text' : 'password'} autoComplete={issue ? 'current-password' : 'new-password'}
          placeholder={issue ? undefined : t('Ít nhất 8 ký tự')} minLength={issue ? 1 : 8} maxLength={128} required />
      </label>
      {!issue && <label>{t('Nhập lại mật khẩu')}<input type={show ? 'text' : 'password'} name="confirm" required
        minLength={8} maxLength={128} autoComplete="new-password" /></label>}
      <button type="button" className="auth-link" onClick={() => setShow(!show)}>{show ? t('Ẩn mật khẩu') : t('Hiện mật khẩu')}</button>
      {error && <p role="alert" className="auth-field-error">{t(error)}</p>}
      <button type="submit" className="auth-submit" disabled={busy}>{busy ? '…' : issue ? t('Tạo mã dự phòng') : t('Đặt lại mật khẩu')}</button>
    </form>}
  </Dialog>
}
