import { fileURLToPath } from 'node:url'
import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const online = 'http://127.0.0.1:' + (process.env.CARO_ONLINE_PORT ?? '4190')
const proxy = { '/api/caro': online, '/socket.io': { target: online, ws: true } }

export default defineConfig(({ mode }) => ({
  base: './',
  // HTTP LAN pages keep both workers available when Wi-Fi drops. Capacitor bundles the files.
  resolve: { alias: mode === 'production' ? {
    './turn-tables.worker.ts?worker': fileURLToPath(new URL('./src/turn-tables.worker.ts', import.meta.url)) + '?worker&inline',
    './caro-ai.worker.ts?worker': fileURLToPath(new URL('./src/caro-ai.worker.ts', import.meta.url)) + '?worker&inline',
  } : {} },
  plugins: [react(), tailwind()],
  build: { target: 'es2022' },
  worker: { format: 'es' },
  server: { host: '127.0.0.1', proxy },
  preview: { proxy },
}))
