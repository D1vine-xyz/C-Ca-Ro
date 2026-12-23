import { lanInterface } from '../dist/lan.js'
import { fileURLToPath } from 'node:url'

const port = process.env.CARO_ONLINE_PORT ?? '4192'
process.env.CARO_ONLINE_PORT = port
process.env.CARO_ONLINE_HOST ??= '0.0.0.0'
process.env.CARO_DEMO_APK = fileURLToPath(new URL('../../../../frontend/apps/mobile-app/android/app/build/outputs/apk/debug/app-debug.apk', import.meta.url))
process.env.CARO_PUBLIC_URL ??= 'http://' + lanInterface(process.env.CARO_LAN_IP).address + ':' + port
console.log('Caro Omni Mobile · ' + process.env.CARO_PUBLIC_URL)
await import('./local.mjs')
