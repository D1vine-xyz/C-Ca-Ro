import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { publishTunnel, shareUrl } from './tunnel-page.mjs'
import { deployWorker, rememberTunnel } from './worker.mjs'

const cwd = fileURLToPath(new URL('../../../../', import.meta.url))
const portable = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'CaroOmni', 'cloudflared.exe')
const binary = process.env.CLOUDFLARED_BIN || (portable && existsSync(portable) ? portable : 'cloudflared')
const port = 4193
const children = new Set()
const stop = new AbortController()

function shutdown(error) {
  if (stop.signal.aborted) return
  stop.abort()
  if (error) {
    console.error(error.message)
    process.exitCode = 1
  }
  for (const child of children) child.kill()
}

function start(command, args, env) {
  const child = spawn(command, args, { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  children.add(child)
  child.once('error', error => shutdown(error))
  child.once('exit', code => {
    children.delete(child)
    shutdown(new Error(`${command} đã dừng (mã ${code}).`))
  })
  return child
}

async function main() {
  // Do not send tunnel traffic to a different process already using this port.
  await new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', () => reject(new Error('Cổng 4193 đang bận. Kiểm tra phiên Caro Tunnel đã mở.')))
    probe.listen(port, '127.0.0.1', () => probe.close(resolve))
  })
  const tunnel = start(binary, [
    'tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', 'http://127.0.0.1:' + port,
  ])
  let origin
  for (const input of [tunnel.stdout, tunnel.stderr]) {
    createInterface({ input }).on('line', line => {
      const match = line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com(?=\s|$)/)
      if (match) origin = match[0]
      if (/\bERR\b/.test(line)) console.error(line)
    })
  }
  const options = { signal: stop.signal }
  for (let i = 0; !origin && i < 120; i++) await delay(500, undefined, options)
  if (!origin) throw new Error('Cloudflare chưa cấp địa chỉ trong 60 giây.')
  console.log('Đường hầm phiên này:', origin)
  const server = start(process.execPath, [
    '--env-file-if-exists=.env.mobile-demo', 'backend/apps/game-server/scripts/local.mjs',
  ], {
    ...process.env, NODE_ENV: 'production', CARO_CLOUDFLARE: '1', CARO_ONLINE_PORT: String(port),
    CARO_PUBLIC_URL: origin, CARO_LAN: '0', CARO_ONLINE_HOST: '127.0.0.1',
  })
  server.stdout.pipe(process.stdout)
  server.stderr.pipe(process.stderr)
  for (let i = 0; i < 30; i++) {
    await delay(2000, undefined, options)
    try {
      const health = await fetch(origin + '/api/caro/health', {
        redirect: 'error', signal: AbortSignal.any([stop.signal, AbortSignal.timeout(4000)]),
      })
      if (health.ok && (await health.json()).publicUrl === origin) {
        stop.signal.throwIfAborted()
        break
      }
    } catch { stop.signal.throwIfAborted() }
    if (i === 29) throw new Error('Máy chủ chưa truy cập được từ Cloudflare. Giữ nguyên link cũ.')
  }
  rememberTunnel(origin)
  if (process.argv.includes('--worker')) {
    try {
      await deployWorker(origin)
      console.log('Chia sẻ địa chỉ workers.dev ở trên. Giữ tiến trình chạy để chơi.')
    } catch (error) {
      console.error('Chưa cập nhật Worker.', error.message)
      console.log('Giữ cửa sổ này và chạy pnpm worker:connect trong cửa sổ khác.')
    }
    return
  }
  const commit = await publishTunnel(origin)
  console.log('GitHub Pages:', commit.slice(0, 7))
  console.log('Đang chờ GitHub Pages cập nhật…')
  let published = false
  for (let i = 0; i < 36; i++) {
    stop.signal.throwIfAborted()
    try {
      const response = await fetch(shareUrl + 'tunnel.json?v=' + Date.now(), {
        redirect: 'error', signal: AbortSignal.any([stop.signal, AbortSignal.timeout(5000)]),
      })
      if (response.ok && (await response.json()).origin === origin) {
        published = true
        break
      }
    } catch { stop.signal.throwIfAborted() }
    await delay(5000, undefined, options)
  }
  if (published) console.log('Chia sẻ đường dẫn cố định:', shareUrl)
  else console.warn('GitHub Pages chưa xác nhận địa chỉ mới. Tạm dùng đường hầm phiên này:', origin)
  console.log('Giữ máy và tiến trình này hoạt động. Nhấn Ctrl+C để dừng.')
}

process.once('SIGINT', () => shutdown())
process.once('SIGTERM', () => shutdown())
main().catch(shutdown)
