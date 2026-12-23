import { fileURLToPath } from 'node:url'
import { gameServer } from './app.js'
import { openQueue } from './queue.js'
import { lanInterface } from './lan.js'
import { publicServerOrigin } from './origin.js'
import { openRepository } from './repository.js'

const port = Number(process.env.CARO_ONLINE_PORT ?? 4190)
if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new RangeError('Invalid CARO_ONLINE_PORT')
const lan = process.env.CARO_LAN === '1' ? lanInterface(process.env.CARO_LAN_IP) : undefined
const cloudflare = process.env.CARO_CLOUDFLARE === '1'
if (cloudflare && (lan || process.env.NODE_ENV !== 'production')) {
  throw new Error('Cloudflare requires NODE_ENV=production and CARO_LAN disabled')
}
const host = cloudflare ? '127.0.0.1' : lan?.address ?? process.env.CARO_ONLINE_HOST ?? '127.0.0.1'
const publicUrl = lan ? undefined : publicServerOrigin(process.env.CARO_PUBLIC_URL)
const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) throw new Error('DATABASE_URL is required. Run pnpm dev:online or configure SQL Server.')
const redisUrl = lan ? undefined : process.env.REDIS_URL
const assetRoot = fileURLToPath(new URL('../../../../frontend/apps/web-client/dist/', import.meta.url))
const repository = await openRepository(databaseUrl)
try {
  const queue = await openQueue(redisUrl)
  try {
    const app = await gameServer({ repository, queue, assetRoot, lan, publicUrl, cloudflare,
      demoApk: process.env.CARO_DEMO_APK,
      lanUrl: lan || cloudflare ? undefined : process.env.CARO_LAN_URL, logger: process.env.CARO_ONLINE_LOG === '1' })
    try {
      const address = await app.listen({ port, host })
      console.log(lan ? 'Caro Wi-Fi · ' + address + '/?lan=1' : 'Caro Online · ' + address)
      console.log('Ratings: ' + (databaseUrl ? 'SQL Server' : 'in-memory')
        + ' · Queue: ' + (redisUrl ? 'Redis' : 'in-memory'))
      const stop = () => void app.close().catch((error: unknown) => { console.error(error); process.exitCode = 1 })
      process.once('SIGINT', stop)
      process.once('SIGTERM', stop)
    } catch (error) {
      await app.close()
      throw error
    }
  } catch (error) {
    await queue.close()
    throw error
  }
} catch (error) {
  await repository.close()
  throw error
}
