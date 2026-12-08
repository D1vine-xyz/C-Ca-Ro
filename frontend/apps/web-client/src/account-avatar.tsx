import { t } from './i18n'
import { useEffect, useRef, useState } from 'react'
import { accountAvatarSchema, avatarMaxLength, avatarPrefix } from '@caro/shared-types/online'
import { apiFetch } from './mobile-server'

const endpoint = '/api/caro/auth/avatar'
const imageTypes = 'image/jpeg,image/png,image/webp'
const originalSizeLimit = 10 * 1024 * 1024
const outputSize = 192

async function prepareAvatar(file: File): Promise<string> {
  if (!imageTypes.split(',').includes(file.type)) throw new Error('Chọn ảnh JPG, PNG hoặc WebP.')
  if (file.size > originalSizeLimit) throw new Error('Ảnh phải nhỏ hơn hoặc bằng 10 MB.')
  const source = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = source
    try { await image.decode() } catch { throw new Error('Không đọc được ảnh này. Hãy chọn ảnh khác.') }
    const crop = Math.min(image.naturalWidth, image.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = outputSize
    const context = canvas.getContext('2d')
    if (!context || !crop) throw new Error('Không xử lý được ảnh này.')
    context.fillStyle = '#fafafa'
    context.fillRect(0, 0, outputSize, outputSize)
    context.drawImage(image, (image.naturalWidth - crop) / 2, (image.naturalHeight - crop) / 2, crop, crop,
      0, 0, outputSize, outputSize)
    const avatar = canvas.toDataURL('image/jpeg', .85)
    if (!avatar.startsWith(avatarPrefix) || avatar.length > avatarMaxLength) throw new Error('Không nén được ảnh này. Hãy chọn ảnh khác.')
    return avatar
  } finally {
    URL.revokeObjectURL(source)
  }
}

export function AccountAvatar({ username }: { username: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [avatar, setAvatar] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void apiFetch(endpoint, { signal: controller.signal }, { authenticated: true }).then(async response => {
      if (!response.ok) throw new Error('Avatar unavailable')
      const { avatar: stored } = accountAvatarSchema.parse(await response.json() as unknown)
      if (!controller.signal.aborted) setAvatar(stored)
    }).catch(() => {
      if (!controller.signal.aborted) setNotice({ text: 'Không tải được ảnh đại diện.', error: true })
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false)
    })
    return () => controller.abort()
  }, [])

  async function save(file: File | null) {
    if (busy) return
    setBusy(true)
    setNotice(null)
    try {
      let next: string | null
      try { next = file ? await prepareAvatar(file) : null } catch (error) {
        setNotice({ text: error instanceof Error ? error.message : 'Không xử lý được ảnh này.', error: true })
        return
      }
      const response = await apiFetch(endpoint, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ avatar: next }),
      }, { authenticated: true })
      if (response.status === 401) {
        setNotice({ text: 'Phiên đăng nhập đã hết. Hãy đăng nhập lại.', error: true })
        return
      }
      if (!response.ok) throw new Error('Avatar update failed')
      const { avatar: stored } = accountAvatarSchema.parse(await response.json() as unknown)
      setAvatar(stored)
      setNotice({ text: file ? 'Đã lưu ảnh đại diện.' : 'Đã gỡ ảnh đại diện.', error: false })
    } catch {
      setNotice({ text: 'Chưa lưu được ảnh đại diện. Hãy thử lại.', error: true })
    } finally {
      setBusy(false)
    }
  }

  return <section className="auth-avatar" aria-label={t("Ảnh đại diện")} aria-busy={busy}>
    <div className="auth-avatar-preview">
      {avatar ? <img src={avatar} width={64} height={64} alt={t("Ảnh đại diện hiện tại")} />
        : <span aria-hidden="true">{Array.from(username)[0]?.toLocaleUpperCase('vi')}</span>}
    </div>
    <div className="auth-avatar-actions">
      <input ref={input} type="file" accept={imageTypes} aria-label={t("Chọn ảnh đại diện")} hidden onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) void save(file)
      }} />
      <button type="button" className="auth-secondary" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? t("Đang xử lý…") : avatar ? t("Đổi ảnh") : t("Thêm ảnh")}
      </button>
      {avatar && <button type="button" className="auth-link" disabled={busy} onClick={() => void save(null)}>{t("Gỡ ảnh")}</button>}
    </div>
    {notice && <p role={notice.error ? 'alert' : 'status'} className={'auth-notice' + (notice.error ? ' auth-error' : '')}>{t(notice.text)}</p>}
  </section>
}
