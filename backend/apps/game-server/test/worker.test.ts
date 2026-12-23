import { afterEach, expect, it, vi } from 'vitest'
import worker from '../src/worker.js'

const site = 'https://caro-omni.example.workers.dev'
const env = { CARO_TUNNEL: 'https://demo-caro.trycloudflare.com' }
const server = vi.fn<(request: Request) => Promise<Response>>()
function send(path: string, init = {}, config = env) {
  vi.stubGlobal('fetch', server)
  return worker.fetch(new Request(site + path, init), config)
}
afterEach(() => {
  vi.unstubAllGlobals()
  server.mockReset()
})

it('keeps Socket.IO on the configured tunnel with its own Host and Origin', async () => {
  const response = new Response()
  server.mockResolvedValue(response)
  const path = '/socket.io/?EIO=4&transport=websocket'
  expect(await send(path, { headers: { Host: new URL(site).host, Origin: site, Upgrade: 'websocket' } })).toBe(response)
  const proxy = server.mock.calls[0]![0]
  expect(proxy.url).toBe(env.CARO_TUNNEL + path)
  expect(proxy.headers.get('Host')).toBeNull()
  expect(proxy.headers.get('Origin')).toBe(env.CARO_TUNNEL)
  expect(proxy.headers.get('Upgrade')).toBe('websocket')
})

it('preserves POST body, native Origin and session cookies without following redirects', async () => {
  const cookie = 'session=test; Secure; HttpOnly'
  server.mockResolvedValue(new Response(null, { headers: { 'Set-Cookie': cookie } }))
  const result = await send('/api/caro/auth/login', {
    method: 'POST', body: '{}', headers: { Origin: 'capacitor://localhost', Cookie: 'a=b' },
  })
  expect(result.headers.get('Set-Cookie')).toBe(cookie)
  const proxy = server.mock.calls[0]![0]
  expect(proxy.method).toBe('POST')
  expect(await proxy.text()).toBe('{}')
  expect(proxy.headers.get('Cookie')).toBe('a=b')
  expect(proxy.headers.get('Origin')).toBe('capacitor://localhost')
  expect(server).toHaveBeenCalledWith(proxy, { redirect: 'manual' })
})

it('rejects unrelated origins and invalid destinations before sending credentials', async () => {
  expect((await send('/', { headers: { Origin: 'https://example.org' } })).status).toBe(403)
  expect((await send('/', {}, { CARO_TUNNEL: env.CARO_TUNNEL + '.example.org' })).status).toBe(503)
  expect(server).not.toHaveBeenCalled()
  server.mockResolvedValue(new Response())
  await send('//example.org/')
  expect(new URL(server.mock.calls[0]![0].url).origin).toBe(env.CARO_TUNNEL)
})

it('uses the stable address in invites only after validating the server', async () => {
  const data = { accounts: true, online: true, lan: false, publicUrl: env.CARO_TUNNEL }
  server.mockResolvedValueOnce(Response.json(data)).mockResolvedValueOnce(Response.json({}))
    .mockRejectedValueOnce(new Error('offline'))
  expect(await (await send('/api/caro/health')).json()).toEqual({ ...data, publicUrl: site })
  expect((await send('/api/caro/health')).status).toBe(503)
  expect((await send('/')).status).toBe(503)
})
