import type { IncomingMessage } from 'node:http'
import { z } from 'zod'

const authMethods = new Map<string, readonly string[]>([
  ['/api/caro/auth/session', ['GET']],
  ['/api/caro/auth/login', ['POST']],
  ['/api/caro/auth/register', ['POST']],
  ['/api/caro/auth/recovery-code', ['POST']],
  ['/api/caro/auth/forgot-password', ['POST']],
  ['/api/caro/auth/reset-password', ['POST']],
  ['/api/caro/auth/logout', ['POST']],
  ['/api/caro/auth/profile', ['PATCH']],
  ['/api/caro/auth/avatar', ['GET', 'PATCH']],
])
const session = z.object({ account: z.object({ username: z.string(), email: z.email() }).nullable() })

export function supportsAuthRoute(path: string, method: string | undefined): boolean {
  return method !== undefined && (authMethods.get(path)?.includes(method) ?? false)
}

export function accountClient(port: number) {
  const upstream = 'http://127.0.0.1:' + port

  async function forward(path: string, request: Pick<IncomingMessage, 'headers' | 'method'>, body?: unknown): Promise<Response> {
    const headers = new Headers()
    if (request.headers.cookie) headers.set('Cookie', request.headers.cookie)
    if (request.headers['content-type']) headers.set('Content-Type', request.headers['content-type'])
    return fetch(upstream + path, {
      method: request.method ?? 'GET', headers, redirect: 'error', signal: AbortSignal.timeout(3000),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  }

  async function signedIn(request: IncomingMessage): Promise<boolean> {
    if (!request.headers.cookie) return false
    const response = await forward('/api/caro/auth/session', { headers: request.headers, method: 'GET' })
    if (!response.ok) throw new Error('Account server unavailable')
    return session.parse(await response.json()).account !== null
  }

  return { forward, signedIn }
}
