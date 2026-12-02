import { describe, expect, it } from 'vitest'
import { homeCamera, pixelAt, pointAt, positionName, viewFor, zoomCamera } from '../src/index.js'

const board = { minRow: -8, minCol: 0, height: 23, width: 15 }
describe('board coordinates', () => {
  it('round-trips expanded bounds at different sizes and rejects clicks outside the board', () => {
    for (const size of [320, 640, 1000]) {
      const view = viewFor(size, size * .8, board, homeCamera)
      const point = { row: -7, col: 2 }
      expect(pointAt(view, pixelAt(view, point))).toEqual(point)
      expect(pointAt(view, { x: -100, y: -100 })).toBeNull()
    }
    expect(positionName({ row: -2, col: 27 })).toBe('AB−2')
  })

  it('zooms around the pointer and caps its magnification', () => {
    const before = viewFor(600, 600, board, homeCamera)
    const point = { row: 4, col: 7 }
    const target = pixelAt(before, point)
    const camera = zoomCamera(homeCamera, before, target, 2)
    const after = viewFor(600, 600, board, camera)
    expect(pixelAt(after, point)).toEqual(target)
    expect(zoomCamera(camera, after, target, 10).zoom).toBe(4)
    expect(zoomCamera(camera, after, target, .05)).toEqual(homeCamera)
  })
})
