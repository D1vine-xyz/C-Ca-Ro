import { describe, expect, it } from 'vitest'
import { showsWelcome } from '../src/entry-route'

describe('shared web and native entry point', () => {
  it.each(['/', '/#luat-choi', '/#hoi-dap', '/?play=0', '/?room=', '/?utm_source=demo'])(
    'keeps %s on the public introduction', path => {
      expect(showsWelcome(new URL(path, 'https://localhost'))).toBe(true)
    })
  it.each(['/?play=1', '/?account=1', '/?room=T9X7M2', '/?lan=1', '/#caro-challenge=demo'])(
    'routes %s through the session gate', path => {
      expect(showsWelcome(new URL(path, 'https://localhost'))).toBe(false)
    })
})
