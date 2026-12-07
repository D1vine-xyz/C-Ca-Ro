import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { z } from 'zod'
import { accountResponseSchema } from '@caro/shared-types/online'
import './account.css'

type Account = z.infer<typeof accountResponseSchema>['account']
type Notice = { kind: 'error' | 'success'; text: string }
type Field = 'username' | 'email' | 'password' | 'confirm'
const messages: Record<string, string> = {
  'invalid-input': 'Kiểm tra lại email, tên người chơi và mật khẩu.',
  'invalid-login': 'Email hoặc mật khẩu chưa đúng.',
  'account-conflict': 'Email hoặc tên người chơi đã được sử dụng.',
  'database-offline': 'Máy chủ tài khoản chưa sẵn sàng.',
}
const invalidFields: Record<Field, string> = {
  username: 'Nhập tên người chơi từ 3 đến 32 ký tự.',
  email: 'Nhập địa chỉ email hợp lệ.',
  password: 'Nhập mật khẩu.',
  confirm: 'Nhập lại mật khẩu.',
}

export default function AccountPage() {
  const [account, setAccount] = useState<Account>(null)
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [phase, setPhase] = useState<'checking' | 'ready' | 'submitting'>('checking')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [fieldError, setFieldError] = useState<{ field: Field; text: string } | null>(null)
  const [visiblePassword, setVisiblePassword] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  const focusTitle = useRef(false)
  const busy = phase !== 'ready'

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/caro/auth/session', { signal: controller.signal })
      .then(async response => setAccount(accountResponseSchema.parse(await response.json()).account))
      .catch(() => {
        if (!controller.signal.aborted) setNotice({ kind: 'error', text: 'Không tải được phiên đăng nhập.' })
      })
      .finally(() => { if (!controller.signal.aborted) setPhase('ready') })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!focusTitle.current) return
    focusTitle.current = false
    title.current?.focus()
  }, [account, mode])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setNotice(null)
    setFieldError(null)
    const form = event.currentTarget
    const data = new FormData(form)
    const action = account ? 'logout' : mode
    const body: Record<string, string> = {}
    if (!account) {
      const invalid = form.querySelector<HTMLInputElement>('input:invalid')
      if (invalid) {
        const field = invalid.name as Field
        const text = field === 'password' && invalid.validity.tooShort
          ? 'Mật khẩu cần ít nhất 8 ký tự.'
          : invalidFields[field]
        setFieldError({ field, text })
        invalid.focus()
        return
      }
      body.email = String(data.get('email') ?? '').trim()
      body.password = String(data.get('password') ?? '')
      if (mode === 'register') {
        body.username = String(data.get('username') ?? '').trim()
        if (body.username.length < 3 || !/^[\p{L}\p{N}_-]+$/u.test(body.username) || /^guest_/i.test(body.username)) {
          setFieldError({ field: 'username', text: 'Dùng 3–32 chữ cái, chữ số, dấu gạch dưới hoặc dấu gạch ngang. Tên không được bắt đầu bằng Guest_.' })
          form.querySelector<HTMLInputElement>('[name="username"]')?.focus()
          return
        }
        if (body.password !== data.get('confirm')) {
          setFieldError({ field: 'confirm', text: 'Hai mật khẩu chưa khớp.' })
          form.querySelector<HTMLInputElement>('[name="confirm"]')?.focus()
          return
        }
        try {
          const token = sessionStorage.getItem('caro-online-guest')
          if (token) body.guestToken = token
        } catch { /* Registration also works without guest storage. */ }
      }
    }
    setPhase('submitting')
    try {
      const response = await fetch('/api/caro/auth/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const payload: unknown = await response.json()
      if (!response.ok) {
        const result = z.object({ error: z.string() }).safeParse(payload)
        const text = response.status === 429 ? 'Bạn thử quá nhiều lần. Vui lòng đợi một phút.' :
          (result.success && messages[result.data.error]) || 'Chưa thực hiện được. Hãy thử lại.'
        setNotice({ kind: 'error', text })
        return
      }
      const nextAccount = accountResponseSchema.parse(payload).account
      focusTitle.current = true
      setAccount(nextAccount)
      try { sessionStorage.removeItem('caro-online-guest') } catch { /* Current session uses its cookie. */ }
      setMode('login')
      setVisiblePassword(false)
      const text = action === 'logout' ? 'Đã đăng xuất.' : action === 'register' ? 'Đã tạo tài khoản.' : 'Đã đăng nhập.'
      setNotice({ kind: 'success', text })
    } catch { setNotice({ kind: 'error', text: 'Không liên lạc được với máy chủ tài khoản.' }) }
    finally { setPhase('ready') }
  }

  function fieldProps(field: Field) {
    const invalid = fieldError?.field === field
    return {
      'aria-invalid': invalid || undefined,
      'aria-describedby': invalid ? 'auth-field-error' : undefined,
      onChange: () => {
        if (invalid || (field === 'password' && fieldError?.field === 'confirm')) setFieldError(null)
      },
    }
  }

  function fieldMessage(field: Field) {
    return fieldError?.field === field &&
      <p id="auth-field-error" className="auth-field-error" role="alert">{fieldError.text}</p>
  }

  const back = new URL(location.href)
  back.searchParams.delete('account')
  const registering = mode === 'register'
  const passwordType = visiblePassword ? 'text' : 'password'
  const submitLabel = account ? 'Đăng xuất' : registering ? 'Tạo tài khoản' : 'Đăng nhập'
  const pendingLabel = phase === 'checking' ? 'Đang kiểm tra phiên…' :
    account ? 'Đang đăng xuất…' : registering ? 'Đang tạo tài khoản…' : 'Đang đăng nhập…'
  return <div className="auth-page">
    <header className="auth-header">
      <div className="brand auth-brand"><span aria-hidden="true">⌗</span>Caro <b>Omni</b></div>
      <a className="auth-back" href={back.href}><span aria-hidden="true">←</span> Về bàn cờ</a>
    </header>
    <main className="auth-layout">
      <section className="auth-panel" aria-labelledby="auth-title">
        <h1 id="auth-title" ref={title} tabIndex={-1}>{account ? 'Tài khoản' : registering ? 'Đăng ký' : 'Đăng nhập'}</h1>
        <form className="auth-form" key={account ? 'account' : mode} noValidate aria-busy={busy} onSubmit={event => void submit(event)}>
          {account ? <dl className="auth-details">
            <div><dt>Tên người chơi</dt><dd>{account.username}</dd></div>
            <div><dt>Email</dt><dd>{account.email}</dd></div>
          </dl> : <>
            {registering && <div>
              <label htmlFor="auth-username">Tên người chơi</label>
              <input id="auth-username" name="username" autoComplete="nickname" minLength={3} maxLength={32} required {...fieldProps('username')} />
              {fieldMessage('username')}
            </div>}
            <div>
              <label htmlFor="auth-email">Email</label>
              <input id="auth-email" name="email" type="email" autoComplete="email" maxLength={254} required placeholder="ban@example.com" {...fieldProps('email')} />
              {fieldMessage('email')}
            </div>
            <div>
              <label htmlFor="auth-password">Mật khẩu</label>
              <div className="auth-password">
                <input id="auth-password" name="password" type={passwordType} autoComplete={registering ? 'new-password' : 'current-password'}
                  minLength={registering ? 8 : 1} maxLength={128} required placeholder={registering ? 'Ít nhất 8 ký tự' : undefined} {...fieldProps('password')} />
                <button type="button" className="auth-link" aria-label={visiblePassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  aria-controls={registering ? 'auth-password auth-confirm' : 'auth-password'} onClick={() => setVisiblePassword(!visiblePassword)}>
                  {visiblePassword ? 'Ẩn' : 'Hiện'}
                </button>
              </div>
              {fieldMessage('password')}
            </div>
            {registering && <div>
              <label htmlFor="auth-confirm">Nhập lại mật khẩu</label>
              <input id="auth-confirm" name="confirm" type={passwordType} autoComplete="new-password" maxLength={128} required {...fieldProps('confirm')} />
              {fieldMessage('confirm')}
            </div>}
          </>}
          {notice?.kind === 'error' && <p role="alert" className="auth-notice auth-error">{notice.text}</p>}
          <button type="submit" disabled={busy} className="auth-submit">{busy ? pendingLabel : submitLabel}</button>
        </form>
        {notice?.kind === 'success' && <p role="status" className="auth-notice">{notice.text}</p>}
        {!account && <p className="auth-switch">{registering ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'}{' '}
          <button type="button" className="auth-link" disabled={busy} onClick={() => {
            focusTitle.current = true
            setMode(registering ? 'login' : 'register')
            setNotice(null)
            setFieldError(null)
            setVisiblePassword(false)
          }}>{registering ? 'Đăng nhập' : 'Đăng ký'}</button>
        </p>}
      </section>
      <div className="auth-art" aria-hidden="true" />
    </main>
  </div>
}
