import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { z } from 'zod'
import { accountResponseSchema } from '@caro/shared-types/online'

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
      setNotice(action === 'logout' ? 'Đã đăng xuất.' : action === 'register' ? 'Đã tạo tài khoản.' : 'Đã đăng nhập.')
    } catch { setNotice('Không liên lạc được với máy chủ tài khoản.') }
    finally { setBusy(false) }
  }
  const back = new URL(location.href)
  back.searchParams.delete('account')
  const registering = mode === 'register'
  return <main className="app account-page"><div className="account-card">
    <a className="account-back" href={back.href}>← Về bàn cờ</a>
    <h1>{account ? account.username : registering ? 'Đăng ký' : 'Đăng nhập'}</h1>
    <form className="form-stack" key={account ? 'account' : mode} onSubmit={event => void submit(event)}>
      {account ? <p>{account.email}</p> : <>
        {registering && <label>Tên người chơi<input name="username" autoComplete="nickname" minLength={3} maxLength={32} required placeholder="3–32 chữ, số, dấu gạch" /></label>}
        <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
        <label>Mật khẩu<input name="password" type="password" autoComplete={registering ? 'new-password' : 'current-password'} minLength={registering ? 8 : 1} maxLength={128} required placeholder={registering ? 'Ít nhất 8 ký tự' : undefined} /></label>
        {registering && <label>Nhập lại mật khẩu<input name="confirm" type="password" autoComplete="new-password" required /></label>}
      </>}
      <button type="submit" disabled={busy} className="primary">{account ? 'Đăng xuất' : registering ? 'Tạo tài khoản' : 'Đăng nhập'}</button>
    </form>
    {notice && <p role="status" className="account-notice">{notice}</p>}
    {!account && <button type="button" className="account-switch" disabled={busy} onClick={() => { setMode(registering ? 'login' : 'register'); setNotice('') }}>
      {registering ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký'}
    </button>}
  </div></main>
}
