import { fileURLToPath } from 'node:url'
import { gameServer } from './app.js'
import { openQueue } from './queue.js'
import { openRepository } from './repository.js'

const port = Number(process.env.CARO_ONLINE_PORT ?? 4190)
if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new RangeError('Invalid CARO_ONLINE_PORT')
const host = process.env.CARO_ONLINE_HOST ?? '127.0.0.1'
const assetRoot = fileURLToPath(new URL('../../../../frontend/apps/web-client/dist/', import.meta.url))
const repository = await openRepository(process.env.DATABASE_URL)
try {
  const queue = await openQueue(process.env.REDIS_URL)
  try {
    const app = await gameServer({ repository, queue, assetRoot, logger: process.env.CARO_ONLINE_LOG === '1' })
    try {
      const address = await app.listen({ port, host })
      console.log('Caro Online · ' + address)
      console.log('Ratings: ' + (process.env.DATABASE_URL ? 'PostgreSQL' : 'in-memory')
        + ' · Queue: ' + (process.env.REDIS_URL ? 'Redis' : 'in-memory'))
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
