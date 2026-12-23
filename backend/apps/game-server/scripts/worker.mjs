import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const state = join(root, '.caro-data', 'quick-tunnel.txt')
const tools = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'CaroOmni', 'tools')
const wrangler = tools && join(tools, 'node_modules', 'wrangler', 'bin', 'wrangler.js')
const portable = wrangler && existsSync(wrangler)

function run(args) {
  const cli = portable ? [wrangler] : [process.env.npm_execpath, 'dlx', 'wrangler@4.177.0']
  if (!cli[0]) throw Error('Hãy chạy lệnh bằng pnpm.')
  const env = { ...process.env, WRANGLER_HIDE_BANNER: 'true', WRANGLER_SEND_METRICS: 'false' }
  if (portable) env.npm_config_prefix = tools
  execFileSync(process.execPath, [...cli, ...args], { cwd: root, env, stdio: 'inherit', windowsHide: true })
}

function validate(origin) {
  if (!/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(origin)) throw Error('Địa chỉ Quick Tunnel không hợp lệ.')
}

export function rememberTunnel(origin) {
  validate(origin)
  mkdirSync(join(root, '.caro-data'), { recursive: true })
  writeFileSync(state, origin, 'utf8')
}

export async function deployWorker(origin, dryRun = false) {
  validate(origin)
  const response = await fetch(origin + '/api/caro/health', { redirect: 'error', signal: AbortSignal.timeout(10000) })
  const info = await response.json()
  if (!response.ok || info.publicUrl !== origin || info.accounts !== true || info.online !== true || info.lan !== false) {
    throw Error('Đường hầm chưa sẵn sàng. Kiểm tra lại pnpm tunnel.')
  }
  run(['deploy', '--config', 'backend/apps/game-server/wrangler.toml', '--var', 'CARO_TUNNEL:' + origin,
    ...(dryRun ? ['--dry-run'] : [])])
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    if (!existsSync(state)) throw Error('Hãy mở pnpm tunnel trước.')
    if (process.argv.includes('--connect')) {
      run(['login', '--device', ...(portable ? ['--use-keyring'] : []),
        '--scopes', 'account:read', 'user:read', 'workers:write'])
    }
    await deployWorker(readFileSync(state, 'utf8').trim(), process.argv.includes('--dry-run'))
  } catch (error) {
    console.error('Chưa triển khai được Worker.', error.message)
    process.exitCode = 1
  }
}
