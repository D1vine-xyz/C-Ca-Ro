import { useEffect, useState } from 'react'
import { z } from 'zod'

const networkInfo = z.object({ lan: z.boolean().optional(), lanUrl: z.url({protocol: /^https?$/}).optional() })

export function useLanLink() {
  const [info, setInfo] = useState<ReturnType<typeof networkInfo.parse>>({})
  useEffect(() => {
    const controller = new AbortController()
    void fetch('./api/caro/health', {signal: controller.signal}).then(async response => {
      if (!response.ok) return
      const result = networkInfo.safeParse(await response.json() as unknown)
      if (result.success && !controller.signal.aborted) setInfo(result.data)
    }).catch(() => {})
    return () => controller.abort()
  }, [])
  return info
}
