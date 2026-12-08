import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const mobile = fileURLToPath(new URL('../', import.meta.url))
const web = resolve(mobile, '../web-client')
const android = join(mobile, 'android')
const nativeRequire = createRequire(import.meta.url)
const webRequire = createRequire(join(web, 'package.json'))
const configFile = resolve(mobile, '../../../.env.mobile-demo')
if (existsSync(configFile)) process.loadEnvFile(configFile)
const apk = process.argv.includes('--apk')
const debug = apk || process.env.CARO_MOBILE_DEBUG === '1'
const env = { ...process.env, VITE_CARO_ALLOW_HTTP: debug ? '1' : '0' }
if (process.platform === 'win32' && !env.ANDROID_HOME && env.LOCALAPPDATA) {
  const sdk = join(env.LOCALAPPDATA, 'Android', 'Sdk')
  if (existsSync(sdk)) env.ANDROID_HOME = sdk
}

function run(command, args, cwd) {
  const task = spawnSync(command, args, { cwd, env, stdio: 'inherit' })
  if (task.error) throw task.error
  if (task.status !== 0) process.exit(task.status ?? 1)
}

run(process.execPath, [join(dirname(webRequire.resolve('vite/package.json')), 'bin/vite.js'),
  'build', '--mode', debug ? 'mobile-debug' : 'mobile', '--outDir', 'dist-mobile'], web)
const assets = readdirSync(join(web, 'dist-mobile/assets'))
if (!assets.some(name => /^caro-ai\.worker-.*\.js$/.test(name))) {
  throw new Error('Thiếu AI Worker trong bundle mobile')
}
const cap = join(dirname(nativeRequire.resolve('@capacitor/cli/package.json')), 'bin/capacitor')
run(process.execPath, [cap, 'sync', ...(apk ? ['android'] : [])], mobile)
if (apk) {
  if (process.platform === 'win32') {
    run(process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', 'gradlew.bat', 'assembleDebug'], android)
  } else {
    run('./gradlew', ['assembleDebug'], android)
  }
  console.log(join(android, 'app/build/outputs/apk/debug/app-debug.apk'))
}
