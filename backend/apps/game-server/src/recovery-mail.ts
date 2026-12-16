import { z } from 'zod'

export function recoveryMailer() {
  const key = process.env.CARO_RESEND_API_KEY?.trim()
  const from = z.email().safeParse(process.env.CARO_MAIL_FROM?.trim())
  if (!key || !from.success) return null
  return async (recipient: string, code: string) => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        from: 'Caro Omni <' + from.data + '>', to: [recipient],
        subject: 'Caro Omni – Đặt lại mật khẩu / Password reset',
        text: [
          'Mã khôi phục Caro Omni của bạn có hiệu lực trong 15 phút.',
          'Your Caro Omni recovery code expires in 15 minutes.',
          '', code.match(/.{4}/g)!.join('-'), '',
          'Nếu bạn không yêu cầu đổi mật khẩu, hãy bỏ qua thư này. Không chia sẻ mã với bất kỳ ai.',
          'If you did not request this, ignore this email. Never share your code.',
        ].join('\n'),
      }),
    })
    if (!response.ok) throw new Error('Recovery mail delivery failed')
    z.object({ id: z.string().min(1) }).parse(await response.json() as unknown)
  }
}
