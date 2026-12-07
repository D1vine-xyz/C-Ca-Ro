import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { z } from 'zod'
import { accountResponseSchema } from '@caro/shared-types/online'
import './account.css'

type Account = z.infer<typeof accountResponseSchema>['account']
const messages: Record<string, string> = {
  'invalid-input': 'Kiểm tra lại email, tên người chơi và mật khẩu.',
  'invalid-login': 'Email hoặc mật khẩu chưa đúng.',
  'account-conflict': 'Email hoặc tên người chơi đã được sử dụng.',
  'database-offline': 'Máy chủ tài khoản chưa sẵn sàng.',
}

export default function AccountPage() {
  const [account, setAccount] = useState<Account>(null)
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [busy, setBusy] = useState(true)
  const [notice, setNotice] = useState('')
  const [visiblePassword, setVisiblePassword] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/caro/auth/session', { signal: controller.signal })
      .then(async response => setAccount(accountResponseSchema.parse(await response.json()).account))
      .catch(() => { if (!controller.signal.aborted) setNotice('Không tải được phiên đăng nhập.') })
      .finally(() => { if (!controller.signal.aborted) setBusy(false) })
    return () => controller.abort()
  }, [])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    const action = account ? 'logout' : mode
    const body: Record<string, string> = {}
    if (!account) {
      body.email = String(data.get('email')).trim()
      body.password = String(data.get('password'))
      if (mode === 'register') {
        body.username = String(data.get('username')).trim()
        if (body.password !== data.get('confirm')) { setNotice('Hai mật khẩu chưa khớp.'); return }
        try {
          const token = sessionStorage.getItem('caro-online-guest')
          if (token) body.guestToken = token
        } catch { /* Registration also works without guest storage. */ }
      }
    }
    setBusy(true)
    setNotice('')
    try {
      const response = await fetch('/api/caro/auth/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const payload: unknown = await response.json()
      if (!response.ok) {
        const result = z.object({ error: z.string() }).safeParse(payload)
        setNotice(response.status === 429 ? 'Bạn thử quá nhiều lần. Vui lòng đợi một phút.' :
          (result.success && messages[result.data.error]) || 'Chưa thực hiện được. Hãy thử lại.')
        return
      }
      setAccount(accountResponseSchema.parse(payload).account)
      try { sessionStorage.removeItem('caro-online-guest') } catch { /* Current session uses its cookie. */ }
      setMode('login')
      setVisiblePassword(false)
      setNotice(action === 'logout' ? 'Đã đăng xuất.' : action === 'register' ? 'Đã tạo tài khoản.' : 'Đã đăng nhập.')
    } catch { setNotice('Không liên lạc được với máy chủ tài khoản.') }
    finally { setBusy(false) }
  }
  const back = new URL(location.href)
  back.searchParams.delete('account')
  const registering = mode === 'register'
  const passwordType = visiblePassword ? 'text' : 'password'
  return <div className="auth-page">
    <header className="auth-header">
      <div className="brand auth-brand"><span aria-hidden="true">⌗</span>Caro <b>Omni</b></div>
      <a className="auth-back" href={back.href}><span aria-hidden="true">←</span> Về bàn cờ</a>
    </header>
    <main className="auth-layout">
      <section className="auth-panel" aria-labelledby="auth-title">
        <h1 id="auth-title">{account ? 'Tài khoản' : registering ? 'Đăng ký' : 'Đăng nhập'}</h1>
        <form className="auth-form" key={account ? 'account' : mode} onSubmit={event => void submit(event)}>
          {account ? <dl className="auth-details">
            <div><dt>Tên người chơi</dt><dd>{account.username}</dd></div>
            <div><dt>Email</dt><dd>{account.email}</dd></div>
          </dl> : <>
            {registering && <label>Tên người chơi<input name="username" autoComplete="nickname" minLength={3} maxLength={32} required /></label>}
            <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required placeholder="ban@example.com" /></label>
            <div>
              <label htmlFor="auth-password">Mật khẩu</label>
              <div className="auth-password">
                <input id="auth-password" name="password" type={passwordType} autoComplete={registering ? 'new-password' : 'current-password'}
                  minLength={registering ? 8 : 1} maxLength={128} required placeholder={registering ? 'Ít nhất 8 ký tự' : undefined} />
                <button type="button" className="auth-link" aria-label={visiblePassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  aria-controls="auth-password" onClick={() => setVisiblePassword(!visiblePassword)}>
                  {visiblePassword ? 'Ẩn' : 'Hiện'}
                </button>
              </div>
            </div>
            {registering && <label>Nhập lại mật khẩu<input name="confirm" type={passwordType} autoComplete="new-password" maxLength={128} required /></label>}
          </>}
          <button type="submit" disabled={busy} className="auth-submit">{account ? 'Đăng xuất' : registering ? 'Tạo tài khoản' : 'Đăng nhập'}</button>
        </form>
        {notice && <p role="status" className="auth-notice">{notice}</p>}
        {!account && <p className="auth-switch">{registering ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'}{' '}
          <button type="button" className="auth-link" disabled={busy} onClick={() => {
            setMode(registering ? 'login' : 'register')
            setNotice('')
            setVisiblePassword(false)
          }}>{registering ? 'Đăng nhập' : 'Đăng ký'}</button>
        </p>}
      </section>
      <div className="auth-art" aria-hidden="true" />
    </main>
  </div>
}
