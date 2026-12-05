process.env.CARO_LAN = '1'
process.env.CARO_ONLINE_PORT = process.env.CARO_LAN_PORT ?? '4193'
await import('../dist/server.js')
