import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { reviewGame } from '@caro/ai-engine/review'
import { exampleRecord } from '../src/turn-example'
import { readBook, saveMistakes, toggleFixed } from '../src/review-book'

beforeEach(() => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  })
})
afterEach(() => vi.unstubAllGlobals())

it('preserves completed exercises on repeat analysis and separates profiles', () => {
  const report = reviewGame(exampleRecord)
  saveMistakes('a', exampleRecord, report)
  expect(readBook('a')[0]?.errors).toContainEqual({ move: 14, grade: 'blunder', fixed: false })
  expect(readBook('b')).toEqual([])
  toggleFixed('a', exampleRecord, 14)
  saveMistakes('a', exampleRecord, report)
  expect(readBook('a')).toHaveLength(1)
  expect(readBook('a')[0]?.errors).toContainEqual({ move: 14, grade: 'blunder', fixed: true })
  expect(readBook('a')[0]?.errors.some(entry => entry.move === 15)).toBe(false)
})

it('bounds storage and ignores games without errors', () => {
  const report = reviewGame(exampleRecord)
  saveMistakes('a', exampleRecord, [])
  expect(readBook('a')).toHaveLength(0)
  for (let n = 0; n < 14; n++) {
    saveMistakes('a', { ...exampleRecord, config: { ...exampleRecord.config, randomSeed: n } }, report)
  }
  expect(readBook('a')).toHaveLength(12)
  expect(readBook('a').at(-1)?.record.config.randomSeed).toBe(2)
})
