import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { localConnection } from '../dist/database.js'

if (!process.env.DATABASE_URL) {
  const script = fileURLToPath(new URL('../sql/CaroOmni.sql', import.meta.url))
  const init = spawnSync('sqlcmd', ['-S', '.', '-E', '-C', '-b', '-i', script], { stdio: 'inherit', windowsHide: true })
  if (init.error) throw init.error
  if (init.status !== 0) throw new Error('Could not prepare the CaroOmni database on the local SQL Server')
  process.env.DATABASE_URL = localConnection
}
await import('../dist/server.js')
