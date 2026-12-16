import { t } from './i18n'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { z } from 'zod'
import { accountResponseSchema, nativeAccountResponseSchema, playerNameMaxLength, playerNameSchema } from '@caro/shared-types/online'
import { LanguagePicker } from './language-picker'
import { RecoveryDialog } from './account-recovery'
import { AccountAvatar } from './account-avatar'
import { ServerSettings } from './server-settings'
import { apiFetch, loadIdentity, nativeApp, saveIdentity, useServerOrigin } from './mobile-server'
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
  'session-required': 'Phiên đăng nhập đã hết. Hãy đăng nhập lại.',
}
const accountEmail = z.email().max(254)
const accountError = z.object({ error: z.string(), fields: z.array(z.enum(['username', 'email'])).optional() })

function nameError(username: string): string | undefined {
  if (!username) return 'Nhập tên người chơi.'
  if (username.length > playerNameMaxLength) return 'Tên người chơi quá dài.'
  if (!playerNameSchema.safeParse(username).success) return 'Tên có thể dùng chữ, dấu cách và ký tự đặc biệt. Bỏ chữ số và emoji.'
}

function validateFields(email: string, password: string, registration?: { username: string; confirm: string }): FieldErrors {
  const errors: FieldErrors = {}
  if (registration) {
    const error = nameError(registration.username)
    if (error) errors.username = error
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

export default function AccountPage({ onSignedIn, onSignedOut, loginRequired, serverUnavailable }: {
  onSignedIn: () => void
  onSignedOut: () => void
  loginRequired: boolean
  serverUnavailable: boolean
}) {
  const origin = useServerOrigin()
  const [account, setAccount] = useState<Account>(null)
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [recovery, setRecovery] = useState(false)
  const [editingName, setEditingName] = useState(false)
  const [phase, setPhase] = useState<'checking' | 'ready' | 'submitting'>(loginRequired ? 'ready' : 'checking')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [visiblePassword, setVisiblePassword] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  const focusTitle = useRef(false)
  const busy = phase !== 'ready'

  useEffect(() => {
    if (loginRequired) {
      setAccount(null)
      setPhase('ready')
      return
    }
    const controller = new AbortController()
    apiFetch('/api/caro/auth/session', { signal: controller.signal }, { origin, authenticated: true })
      .then(async response => {
        if (!response.ok) throw new Error('Session endpoint unavailable')
        const { account: current } = accountResponseSchema.parse(await response.json() as unknown)
        if (!controller.signal.aborted) setAccount(current)
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice({ kind: 'error', text: 'Không tải được phiên đăng nhập.' })
      })
      .finally(() => { if (!controller.signal.aborted) setPhase('ready') })
    return () => controller.abort()
  }, [origin, loginRequired])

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
    const action = account ? editingName ? 'profile' : 'logout' : mode
    const body: Record<string, string> = {}
    if (action === 'profile') {
      body.username = String(data.get('username') ?? '').trim()
      const error = nameError(body.username)
      if (error) {
        showFieldErrors(form, { username: error })
        return
      }
    } else if (!account) {
      body.email = String(data.get('email') ?? '').trim()
      body.password = String(data.get('password') ?? '')
      const registration = mode === 'register' ? {
        username: String(data.get('username') ?? '').trim(),
        confirm: String(data.get('confirm') ?? ''),
      } : undefined
      if (showFieldErrors(form, validateFields(body.email, body.password, registration))) return
      if (registration) body.username = registration.username
    }
    setPhase('submitting')
    try {
      if (action === 'register') {
        const guest = await loadIdentity('guest', origin)
        if (guest) body.guestToken = guest
      }
      const signIn = action === 'login' || action === 'register'
      const response = await apiFetch(`/api/caro/auth/${action}`, { method: action === 'profile' ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, { origin, signIn, authenticated: !signIn })
      const payload: unknown = await response.json()
      if (!response.ok) {
        const result = accountError.safeParse(payload)
        if (result.success && result.data.error === 'session-required') {
          if (nativeApp) await saveIdentity('session', null, origin)
          setAccount(null)
          setEditingName(false)
        }
        if ((action === 'register' || action === 'profile') && result.success && result.data.error === 'account-conflict') {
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
      let nextAccount: Account
      if (nativeApp && signIn) {
        const session = nativeAccountResponseSchema.parse(payload)
        await saveIdentity('session', session.sessionToken, origin)
        nextAccount = session.account
      } else {
        nextAccount = accountResponseSchema.parse(payload).account
        if (nativeApp && action === 'logout') await saveIdentity('session', null, origin)
      }
      if (signIn && !nextAccount) {
        setNotice({ kind: 'error', text: 'Không tải được phiên đăng nhập.' })
        return
      }
      if (action === 'profile') {
        if (!nextAccount) {
          setNotice({ kind: 'error', text: 'Không nhận được tên đã lưu. Hãy thử lại.' })
          return
        }
        focusTitle.current = true
        setAccount(nextAccount)
        setEditingName(false)
        setNotice({ kind: 'success', text: 'Đã lưu tên người chơi.' })
        return
      }
      await saveIdentity('guest', null, origin)
      if (signIn) {
        onSignedIn()
        return
      }
      focusTitle.current = true
      setAccount(nextAccount)
      setMode('login')
      setVisiblePassword(false)
      setNotice({ kind: 'success', text: 'Đã đăng xuất.' })
      onSignedOut()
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
      <p id={'auth-error-' + field} className="auth-field-error" role="alert">{t(fieldErrors[field])}</p>
  }

  function editName(editing: boolean) {
    setEditingName(editing)
    setFieldErrors({})
    setNotice(null)
  }

  const back = new URL(location.href)
  back.searchParams.delete('account')
  back.searchParams.set('play', '1')
  const registering = mode === 'register'
  const passwordType = visiblePassword ? 'text' : 'password'
  const submitLabel = account ? editingName ? t("Lưu tên") : t("Đăng xuất") : registering ? t("Tạo tài khoản") : t("Đăng nhập")
  const pendingLabel = phase === 'checking' ? t("Đang kiểm tra phiên…") :
    account ? editingName ? t("Đang lưu tên…") : t("Đang đăng xuất…") : registering ? t("Đang tạo tài khoản…") : t("Đang đăng nhập…")
  return <div className="auth-page">
    <header className="auth-header">
      <div className="brand auth-brand"><span aria-hidden="true">⌗</span>Caro <b>Omni</b></div>
      <LanguagePicker />
      {account && <a className="auth-back" href={back.href}><span aria-hidden="true">←</span> {t("Về bàn cờ")}</a>}
    </header>
    <main className="auth-layout">
      <section className="auth-panel" aria-labelledby="auth-title">
        {!account && !nativeApp && <a className="auth-back auth-intro-back" href={location.pathname}>
          <span aria-hidden="true">←</span> {t("Về trang giới thiệu")}
        </a>}
        <h1 id="auth-title" ref={title} tabIndex={-1}>{account ? t("Tài khoản") : registering ? t("Đăng ký") : t("Đăng nhập")}</h1>
        {loginRequired && <p className="auth-switch">{t("Bạn cần đăng nhập để chơi.")}</p>}
        {serverUnavailable && <p className="auth-notice auth-error" role="status">{t("Không tải được phiên đăng nhập.")}</p>}
        {nativeApp && !account && <ServerSettings />}
        {account && <AccountAvatar key={account.email} username={account.username} />}
        <form className="auth-form" key={account ? editingName ? 'edit-name' : 'account' : mode} noValidate aria-busy={busy} onSubmit={event => void submit(event)}>
          {account ? <>
            {editingName ? <div>
              <label htmlFor="auth-username">{t("Tên người chơi")}</label>
              <input id="auth-username" name="username" autoComplete="nickname" maxLength={playerNameMaxLength}
                defaultValue={account.username} required autoFocus {...fieldProps('username')} />
              {fieldMessage('username')}
            </div> : <>
              <dl className="auth-details">
                <div><dt>{t("Tên người chơi")}</dt><dd>{account.username}</dd></div>
                <div><dt>{t("Email")}</dt><dd>{account.email}</dd></div>
              </dl>
              <div className="auth-actions">
                <button type="button" className="auth-secondary" disabled={busy} onClick={() => editName(true)}>{t("Sửa tên")}</button>
                <button type="button" className="auth-secondary" disabled={busy} onClick={() => setRecovery(true)}>{t("Mã khôi phục")}</button>
              </div>
            </>}
          </> : <>
            {registering && <div>
              <label htmlFor="auth-username">{t("Tên người chơi")}</label>
              <input id="auth-username" name="username" autoComplete="nickname" maxLength={playerNameMaxLength}
                placeholder={t("Ví dụ Mèo Caro!")} required {...fieldProps('username')} />
              {fieldMessage('username')}
            </div>}
            <div>
              <label htmlFor="auth-email">{t("Email")}</label>
              <input id="auth-email" name="email" type="email" autoComplete="email" maxLength={254} required placeholder="ban@example.com" {...fieldProps('email')} />
              {fieldMessage('email')}
            </div>
            <div>
              <label htmlFor="auth-password">{t("Mật khẩu")}</label>
              <div className="auth-password">
                <input id="auth-password" name="password" type={passwordType} autoComplete={registering ? 'new-password' : 'current-password'}
                  minLength={registering ? 8 : 1} maxLength={128} required placeholder={registering ? t("Ít nhất 8 ký tự") : undefined} {...fieldProps('password')} />
                <button type="button" className="auth-link" aria-label={visiblePassword ? t("Ẩn mật khẩu") : t("Hiện mật khẩu")}
                  aria-controls={registering ? 'auth-password auth-confirm' : 'auth-password'} onClick={() => setVisiblePassword(!visiblePassword)}>
                  {visiblePassword ? t("Ẩn") : t("Hiện")}
                </button>
              </div>
              {fieldMessage('password')}
            </div>
            {!registering && <button className="auth-link auth-forgot" type="button" disabled={busy || (nativeApp && !origin)}
              onClick={() => setRecovery(true)}>{t("Quên mật khẩu?")}</button>}
            {registering && <div>
              <label htmlFor="auth-confirm">{t("Nhập lại mật khẩu")}</label>
              <input id="auth-confirm" name="confirm" type={passwordType} autoComplete="new-password" maxLength={128} required {...fieldProps('confirm')} />
              {fieldMessage('confirm')}
            </div>}
          </>}
          {notice?.kind === 'error' && <p role="alert" className="auth-notice auth-error">{t(notice.text)}</p>}
          <button type="submit" disabled={busy || (nativeApp && !origin)} className={account && !editingName ? 'auth-secondary auth-signout' : 'auth-submit'}>
            {busy ? pendingLabel : submitLabel}
          </button>
          {editingName && <button type="button" className="auth-secondary" disabled={busy} onClick={() => editName(false)}>{t("Hủy")}</button>}
        </form>
        {recovery && <RecoveryDialog issue={!!account} close={() => setRecovery(false)} />}
        {notice?.kind === 'success' && <p role="status" className="auth-notice">{t(notice.text)}</p>}
        {!account && <p className="auth-switch">{registering ? t("Đã có tài khoản?") : t("Chưa có tài khoản?")}{' '}
          <button type="button" className="auth-link" disabled={busy} onClick={() => {
            focusTitle.current = true
            setMode(registering ? 'login' : 'register')
            setNotice(null)
            setFieldErrors({})
            setVisiblePassword(false)
          }}>{registering ? t("Đăng nhập") : t("Đăng ký")}</button>
        </p>}
      </section>
      <div className="auth-art" aria-hidden="true" />
    </main>
  </div>
}
