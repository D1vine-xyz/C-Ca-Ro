import { create } from 'zustand'
import { Timeline, defaultConfig } from '@caro/game-core'
import type { GameState, GameError } from '@caro/game-core'
import type { GameCommand, GameConfig } from '@caro/shared-types'
import type { Difficulty } from '@caro/ai-engine'
import type { ThemeName } from '@caro/ui-kit'
import { loadMatch, saveMatch } from './storage'

export type Mode = 'local' | 'ai'
export interface MatchSetup { readonly config: GameConfig; readonly mode: Mode; readonly difficulty: Difficulty }
type Preferences = { readonly theme: ThemeName; readonly sound: boolean; readonly confirmTouch: boolean }
interface Model extends Preferences {
  readonly timeline: Timeline
  readonly game: GameState
  readonly mode: Mode
  readonly difficulty: Difficulty
  readonly ready: boolean
  readonly hintsUsed: number
  readonly storageError: boolean
  readonly notice: string
}

const initial = new Timeline(defaultConfig, Date.now())
export const useMatch = create<Model>(() => ({
  timeline: initial, game: initial.state, mode: 'local', difficulty: 'casual', theme: 'midnight',
  sound: true, confirmTouch: true, hintsUsed: 0, storageError: false, notice: '', ready: false,
}))

const errors: Record<GameError, string> = {
  'board-capacity': 'Bàn cờ đã đạt giới hạn mở rộng.', 'clock-expired': 'Đã hết giờ.',
  'clock-running': '', 'draw-pending': 'Đã có lời đề nghị hòa.', 'finished': 'Ván này đã kết thúc.',
  'invalid-time': 'Thời gian nước đi không hợp lệ.', 'no-draw-offer': 'Chưa có lời đề nghị hòa.',
  'occupied': 'Ô này đã có quân.', 'out-of-bounds': 'Ô này nằm ngoài bàn.',
  'wrong-phase': 'Hãy hoàn tất bước khai cuộc trước.', 'wrong-turn': 'Chưa đến lượt.',
}

let writes = Promise.resolve()
let owner: string | undefined
function persist(): void {
  const { ready, timeline, mode, difficulty, theme, sound, confirmTouch, hintsUsed } = useMatch.getState()
  const key = owner
  if (!ready || !key) return
  const record = timeline.record()
  writes = writes.then(() => saveMatch(key, { record, mode, difficulty, theme, sound, confirmTouch, hintsUsed }))
    .then(() => { if (key === owner && useMatch.getState().storageError) useMatch.setState({ storageError: false }) })
    .catch(() => { if (key === owner) useMatch.setState({ storageError: true }) })
}

export async function hydrate(key: string): Promise<void> {
  if (owner === key) return
  owner = key
  const fresh = new Timeline(defaultConfig, Date.now())
  useMatch.setState({ ...useMatch.getInitialState(), timeline: fresh, game: fresh.state })
  try {
    await writes
    const saved = await loadMatch(key)
    if (saved && key === owner) {
      const { record, ...rest } = saved
      const timeline = Timeline.fromRecord(record)
      useMatch.setState({ ...rest, timeline, game: timeline.state })
    }
  } catch {
    if (key === owner) useMatch.setState({ storageError: true })
  } finally {
    if (key === owner) useMatch.setState({ ready: true })
  }
}

export function preferences(prefs: Partial<Preferences>): void {
  useMatch.setState(prefs)
  persist()
}

export function tell(notice: string): void {
  useMatch.setState({ notice })
}

export function start(setup: MatchSetup): void {
  const timeline = new Timeline(setup.config, Date.now())
  useMatch.setState({ timeline, game: timeline.state, mode: setup.mode, difficulty: setup.difficulty, hintsUsed: 0, notice: '' })
  persist()
}

export function dispatch(command: GameCommand, expected: GameState): boolean {
  const { game, timeline } = useMatch.getState()
  if (game !== expected) return false
  const result = timeline.dispatch(command)
  if (!result.ok) {
    if (errors[result.error]) tell(errors[result.error])
    return false
  }
  useMatch.setState({ game: result.state, notice: '' })
  persist()
  return true
}

export function historyMove(direction: 'undo' | 'redo'): void {
  const { timeline, mode } = useMatch.getState()
  if (!timeline[direction]().ok) return
  if (mode === 'ai') {
    while (timeline.state.turn?.seat === 'second' && timeline[direction]().ok) {
      // A Swap2 opening can give the computer several decisions in a row.
    }
  }
  useMatch.setState({ game: timeline.state, notice: '' })
  persist()
}

export function useHint(game: GameState): void {
  const current = useMatch.getState()
  if (game !== current.game || current.mode !== 'ai' || current.hintsUsed >= 3) return
  useMatch.setState({ hintsUsed: current.hintsUsed + 1 })
  persist()
}
