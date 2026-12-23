import { z } from 'zod'

const tunnel = z.string().regex(/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/)
const health = z.object({
  online: z.literal(true), accounts: z.literal(true), lan: z.literal(false), publicUrl: tunnel,
})

function offline() {
  return new Response('Caro Omni đang ngoại tuyến. Vui lòng thử lại sau.', {
    status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '15' },
  })
}

export default {
  async fetch(request: Request, env: { CARO_TUNNEL: string }): Promise<Response> {
    const config = tunnel.safeParse(env.CARO_TUNNEL)
    if (!config.success) return offline()
    const url = new URL(request.url)
    const origin = request.headers.get('Origin')
    if (origin !== null && ![url.origin, 'https://localhost', 'capacitor://localhost'].includes(origin)) {
      return new Response('Forbidden', { status: 403 })
    }

    // Even a path starting with // must never select the upstream host.
    const target = new URL(config.data)
    target.pathname = url.pathname
    target.search = url.search
    const upstream = new Request(target.href, request)
    upstream.headers.delete('Host')
    if (origin === url.origin) upstream.headers.set('Origin', target.origin)
    try {
      const response = await fetch(upstream, { redirect: 'manual' })
      // Pass through the WebSocket upgrade and host-only session cookies intact.
      if (url.pathname !== '/api/caro/health' || request.method !== 'GET' || !response.ok) return response
      const info = health.safeParse(await response.json())
      if (!info.success || info.data.publicUrl !== target.origin) return offline()
      const headers = new Headers(response.headers)
      for (const name of ['Content-Length', 'Content-Encoding', 'ETag']) headers.delete(name)
      headers.set('Cache-Control', 'no-store')
      return Response.json({ ...info.data, publicUrl: url.origin }, { headers })
    } catch {
      return offline()
    }
  },
}
