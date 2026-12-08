import { lanInterface } from '../dist/lan.js'

const port = process.env.CARO_ONLINE_PORT ?? '4192'
process.env.CARO_ONLINE_PORT = port
process.env.CARO_ONLINE_HOST ??= '0.0.0.0'
process.env.CARO_PUBLIC_URL ??= 'http://' + lanInterface(process.env.CARO_LAN_IP).address + ':' + port
console.log('Caro Omni Mobile · ' + process.env.CARO_PUBLIC_URL)
await import('./local.mjs')
