import { useEffect, useState } from 'react'
import { z } from 'zod'
import { apiFetch, nativeApp, useServerOrigin } from './mobile-server'

const webUrl = z.url({ protocol: /^https?$/ }).refine(value => {
  const url = new URL(value)
  return !url.username && !url.password
})
const networkInfo = z.object({
  lan: z.boolean().optional(), accounts: z.boolean().optional(), lanUrl: webUrl.optional(), publicUrl: webUrl.optional(),
})

export function useLanLink() {
  const origin = useServerOrigin()
  const [info, setInfo] = useState<{ origin: string | null; details: ReturnType<typeof networkInfo.parse> }>()
  useEffect(() => {
    if (nativeApp && !origin) return
    const controller = new AbortController()
    const request = nativeApp ? apiFetch('/api/caro/health', {signal: controller.signal}, { origin })
      : fetch('./api/caro/health', {signal: controller.signal})
    void request.then(async response => {
      if (!response.ok) return
      const result = networkInfo.safeParse(await response.json() as unknown)
      if (result.success && !controller.signal.aborted) setInfo({ origin, details: result.data })
    }).catch(() => {})
    return () => controller.abort()
  }, [origin])
  return info?.origin === origin ? info.details : {}
}
