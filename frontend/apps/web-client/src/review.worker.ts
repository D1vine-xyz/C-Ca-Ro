import { reviewGame } from '@caro/ai-engine/review'
import type { GameRecord } from '@caro/shared-types'

self.onmessage = ({ data }: MessageEvent<GameRecord>) => {
  const result = reviewGame(data, count => self.postMessage(count))
  self.postMessage(result)
}
