import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const online = 'http://127.0.0.1:' + (process.env.CARO_ONLINE_PORT ?? '4190')
const proxy = { '/api/caro': online, '/socket.io': { target: online, ws: true } }

export default defineConfig({
  base: './',
  plugins: [react(), tailwind()],
  build: { target: 'es2022' },
  worker: { format: 'es' },
  server: { host: '127.0.0.1', proxy },
  preview: { proxy },
})
