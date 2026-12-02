import type { Bounds, Point } from '@caro/game-core'

export interface Pixel { readonly x: number; readonly y: number }
export interface Camera extends Pixel { readonly zoom: number }
export interface View extends Pixel {
  readonly width: number
  readonly height: number
  readonly cell: number
  readonly bounds: Bounds
}
export const homeCamera: Camera = { x: 0, y: 0, zoom: 1 }

export function viewFor(width: number, height: number, bounds: Bounds, camera: Camera): View {
  const cell = Math.min(width / (bounds.width + 1.8), height / (bounds.height + 1.8)) * camera.zoom
  return {
    width, height, cell, bounds,
    x: (width - (bounds.width - 1) * cell) / 2 + camera.x,
    y: (height - (bounds.height - 1) * cell) / 2 + camera.y,
  }
}

export function pixelAt(view: View, point: Point): Pixel {
  return {
    x: view.x + (point.col - view.bounds.minCol) * view.cell,
    y: view.y + (point.row - view.bounds.minRow) * view.cell,
  }
}

export function pointAt(view: View, { x, y }: Pixel): Point | null {
  if (view.cell <= 0) return null
  const col = Math.round((x - view.x) / view.cell)
  const row = Math.round((y - view.y) / view.cell)
  return row >= 0 && row < view.bounds.height && col >= 0 && col < view.bounds.width
    ? { row: row + view.bounds.minRow, col: col + view.bounds.minCol }
    : null
}

export function samePoint(left: Point | null, right: Point | null): boolean {
  return left === right || (left !== null && right !== null && left.row === right.row && left.col === right.col)
}

export function constrain(camera: Camera, view: View): Camera {
  if (camera.zoom === 1) return homeCamera
  const maxX = view.cell * (view.bounds.width - 1) / 2 + view.width * .36
  const maxY = view.cell * (view.bounds.height - 1) / 2 + view.height * .36
  return {
    zoom: camera.zoom,
    x: Math.min(maxX, Math.max(-maxX, camera.x)),
    y: Math.min(maxY, Math.max(-maxY, camera.y)),
  }
}

export function zoomCamera(camera: Camera, view: View, target: Pixel, factor: number): Camera {
  const zoom = Math.min(4, Math.max(1, camera.zoom * factor))
  const scale = zoom / camera.zoom
  const centerX = view.width / 2
  const centerY = view.height / 2
  return constrain({
    zoom,
    x: target.x - centerX - (target.x - centerX - camera.x) * scale,
    y: target.y - centerY - (target.y - centerY - camera.y) * scale,
  }, { ...view, cell: view.cell * scale })
}

export function columnName(column: number): string {
  if (column < 0) return '−' + columnName(-column - 1)
  let result = ''
  let index = column + 1
  while (index > 0) {
    index -= 1
    result = String.fromCharCode(65 + index % 26) + result
    index = Math.floor(index / 26)
  }
  return result
}

export function positionName(point: Point): string {
  return columnName(point.col) + (point.row >= 0 ? String(point.row + 1) : '−' + String(-point.row))
}
