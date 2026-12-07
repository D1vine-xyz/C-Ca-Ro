import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { z } from 'zod'
import { accountResponseSchema, playerNameMaxLength, playerNameSchema } from '@caro/shared-types/online'
import { useMatch } from './model'
import './account.css'

type Account = z.infer<typeof accountResponseSchema>['account']
type Notice = { kind: 'error' | 'success'; text: string }
type Field = 'username' | 'email' | 'password' | 'confirm'
type FieldErrors = Partial<Record<Field, string>>
const messages: Record<string, string> = {
  'invalid-input': 'Kiểm tra lại email, tên người chơi và mật khẩu.',
  'invalid-login': 'Email hoặc mật khẩu chưa đúng.',
  'account-conflict': 'Email hoặc tên người chơi đã được sử dụng.',
  'database-offline': 'Máy chủ tài khoản chưa sẵn sàng.',
}
const accountEmail = z.email().max(254)
const accountError = z.object({ error: z.string(), fields: z.array(z.enum(['username', 'email'])).optional() })

function validateFields(email: string, password: string, registration?: { username: string; confirm: string }): FieldErrors {
  const errors: FieldErrors = {}
  if (registration && !playerNameSchema.safeParse(registration.username).success) {
    if (!registration.username) errors.username = 'Nhập tên người chơi.'
    else if (registration.username.length > playerNameMaxLength) errors.username = 'Tên người chơi quá dài.'
    else errors.username = 'Tên có thể dùng chữ, dấu cách và ký tự đặc biệt. Bỏ chữ số và emoji.'
  }
  if (!email) errors.email = 'Nhập địa chỉ email.'
  else if (!accountEmail.safeParse(email).success) errors.email = 'Nhập email đầy đủ, ví dụ ban@example.com.'
  if (!password) errors.password = 'Nhập mật khẩu.'
  else if (registration && password.length < 8) errors.password = 'Mật khẩu cần ít nhất 8 ký tự.'
  else if (password.length > 128) errors.password = 'Mật khẩu được tối đa 128 ký tự.'
  if (registration) {
    if (!registration.confirm) errors.confirm = 'Nhập lại mật khẩu.'
    else if (registration.confirm !== password) errors.confirm = 'Hai mật khẩu chưa khớp.'
  }
  return errors
}

export default function AccountPage({ onRegistered }: { onRegistered: () => void }) {
  const theme = useMatch(state => state.theme)
  const [account, setAccount] = useState<Account>(null)
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [phase, setPhase] = useState<'checking' | 'ready' | 'submitting'>('checking')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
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

  function showFieldErrors(form: HTMLFormElement, errors: FieldErrors): boolean {
    const first = Object.keys(errors)[0]
    if (!first) return false
    setFieldErrors(errors)
    form.querySelector<HTMLInputElement>('[name="' + first + '"]')?.focus()
    return true
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setNotice(null)
    setFieldErrors({})
    const form = event.currentTarget
    const data = new FormData(form)
    const action = account ? 'logout' : mode
    const body: Record<string, string> = {}
    if (!account) {
      body.email = String(data.get('email') ?? '').trim()
      body.password = String(data.get('password') ?? '')
      const registration = mode === 'register' ? {
        username: String(data.get('username') ?? '').trim(),
        confirm: String(data.get('confirm') ?? ''),
      } : undefined
      if (showFieldErrors(form, validateFields(body.email, body.password, registration))) return
      if (registration) {
        body.username = registration.username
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
        const result = accountError.safeParse(payload)
        if (action === 'register' && result.success && result.data.error === 'account-conflict') {
          const errors: FieldErrors = {}
          if (result.data.fields?.includes('username')) errors.username = 'Tên này đã được dùng. Hãy chọn tên người chơi khác.'
          if (result.data.fields?.includes('email')) errors.email = 'Email này đã đăng ký. Hãy đăng nhập hoặc dùng email khác.'
          if (showFieldErrors(form, errors)) return
        }
        const text = response.status === 429 ? 'Bạn thử quá nhiều lần. Vui lòng đợi một phút.' :
          (result.success && messages[result.data.error]) || 'Chưa thực hiện được. Hãy thử lại.'
        setNotice({ kind: 'error', text })
        return
      }
      const nextAccount = accountResponseSchema.parse(payload).account
      if (action === 'register' && !nextAccount) {
        setNotice({ kind: 'error', text: 'Máy chủ chưa xác nhận tài khoản mới. Hãy thử đăng nhập.' })
        return
      }
      try { sessionStorage.removeItem('caro-online-guest') } catch { /* Current session uses its cookie. */ }
      if (action === 'register') {
        onRegistered()
        return
      }
      focusTitle.current = true
      setAccount(nextAccount)
      setMode('login')
      setVisiblePassword(false)
      const text = action === 'logout' ? 'Đã đăng xuất.' : 'Đã đăng nhập.'
      setNotice({ kind: 'success', text })
    } catch { setNotice({ kind: 'error', text: 'Không liên lạc được với máy chủ tài khoản.' }) }
    finally { setPhase('ready') }
  }

  function fieldProps(field: Field) {
    const invalid = !!fieldErrors[field]
    return {
      readOnly: busy,
      'aria-invalid': invalid || undefined,
      'aria-describedby': invalid ? 'auth-error-' + field : undefined,
      onChange: () => {
        if (!invalid && !(field === 'password' && fieldErrors.confirm)) return
        setFieldErrors(errors => {
          const remaining = { ...errors }
          delete remaining[field]
          if (field === 'password') delete remaining.confirm
          return remaining
        })
      },
    }
  }

  function fieldMessage(field: Field) {
    return fieldErrors[field] &&
      <p id={'auth-error-' + field} className="auth-field-error" role="alert">{fieldErrors[field]}</p>
  }

  const back = new URL(location.href)
  back.searchParams.delete('account')
  const registering = mode === 'register'
  const passwordType = visiblePassword ? 'text' : 'password'
  const submitLabel = account ? 'Đăng xuất' : registering ? 'Tạo tài khoản' : 'Đăng nhập'
  const pendingLabel = phase === 'checking' ? 'Đang kiểm tra phiên…' :
    account ? 'Đang đăng xuất…' : registering ? 'Đang tạo tài khoản…' : 'Đang đăng nhập…'
  return <div className="auth-page" data-theme={theme}>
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
              <input id="auth-username" name="username" autoComplete="nickname" maxLength={playerNameMaxLength}
                placeholder="Ví dụ Mèo Caro!" required {...fieldProps('username')} />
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
            setFieldErrors({})
            setVisiblePassword(false)
          }}>{registering ? 'Đăng nhập' : 'Đăng ký'}</button>
        </p>}
      </section>
      <div className="auth-art" aria-hidden="true" />
    </main>
  </div>
}
