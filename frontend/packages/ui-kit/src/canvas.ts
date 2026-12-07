import type { MoveRecord, Point, WinningLine } from '@caro/game-core'
import { columnName, pixelAt } from './geometry.js'
import type { View } from './geometry.js'
import type { BoardTheme } from './themes.js'

export interface BoardHint extends Point { readonly estimatedWinChance: number }

export function canvasContext(canvas: HTMLCanvasElement, view: View, pixelRatio: number): CanvasRenderingContext2D | null {
  const width = Math.round(view.width * pixelRatio)
  const height = Math.round(view.height * pixelRatio)
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const context = canvas.getContext('2d')
  if (context) {
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    context.clearRect(0, 0, view.width, view.height)
  }
  return context
}

export function drawGrid(ctx: CanvasRenderingContext2D, view: View, theme: BoardTheme): void {
  const { cell, width, height, x, y, bounds } = view
  if (cell <= 0) return
  ctx.save()
  ctx.scale(width / 600, height / 600)
  ctx.beginPath()
  ctx.rect(0, 0, 600, 600)
  ctx.clip()
  ctx.fillStyle = theme.base
  if (theme.surface) {
    const wash = ctx.createLinearGradient(0, 600, 600, 0)
    wash.addColorStop(0, theme.base)
    wash.addColorStop(1, theme.surface.wash)
    ctx.fillStyle = wash
  }
  ctx.fillRect(0, 0, 600, 600)
  theme.surface?.draw(ctx)
  ctx.restore()
  const right = x + (bounds.width - 1) * cell
  const bottom = y + (bounds.height - 1) * cell
  const firstCol = Math.max(0, Math.floor(-x / cell))
  const lastCol = Math.min(bounds.width - 1, Math.ceil((width - x) / cell))
  const firstRow = Math.max(0, Math.floor(-y / cell))
  const lastRow = Math.min(bounds.height - 1, Math.ceil((height - y) / cell))

  ctx.strokeStyle = theme.grid
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let col = firstCol; col <= lastCol; col += 1) {
    const xx = x + col * cell
    ctx.moveTo(xx, y)
    ctx.lineTo(xx, bottom)
  }
  for (let row = firstRow; row <= lastRow; row += 1) {
    const yy = y + row * cell
    ctx.moveTo(x, yy)
    ctx.lineTo(right, yy)
  }
  ctx.stroke()

  if (cell >= 13) {
    ctx.fillStyle = theme.labelColor
    ctx.font = Math.min(12, cell * .42) + 'px ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let col = firstCol; col <= lastCol; col += 1) {
      ctx.fillText(columnName(bounds.minCol + col), x + col * cell, y - cell * .68)
    }
    for (let row = firstRow; row <= lastRow; row += 1) {
      const index = bounds.minRow + row
      ctx.fillText(index >= 0 ? String(index + 1) : '−' + String(-index), x - cell * .68, y + row * cell)
    }
  }

  if (bounds.width >= 13 && bounds.height >= 13) {
    ctx.fillStyle = theme.labelColor
    const cols = [3, Math.floor((bounds.width - 1) / 2), bounds.width - 4]
    const rows = [3, Math.floor((bounds.height - 1) / 2), bounds.height - 4]
    for (const row of rows) {
      for (const col of cols) {
        ctx.beginPath()
        ctx.arc(x + col * cell, y + row * cell, Math.max(1.3, Math.min(3, cell * .09)), 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
}

function mark(
  ctx: CanvasRenderingContext2D, theme: BoardTheme, stone: 1 | 2, x: number, y: number, cell: number, scale = 1,
): void {
  const radius = cell * .30 * scale
  if (radius <= 0) return
  ctx.save()
  if (theme.marks === 'stones') {
    const gloss = ctx.createRadialGradient(x - radius * .3, y - radius * .42, radius * .10, x, y, radius)
    gloss.addColorStop(0, stone === 1 ? theme.firstShade : '#fffdf7')
    gloss.addColorStop(.78, stone === 1 ? theme.first : theme.second)
    gloss.addColorStop(1, stone === 1 ? '#101514' : theme.secondShade)
    ctx.fillStyle = gloss
    ctx.shadowBlur = radius * .65
    ctx.shadowOffsetY = radius * .20
    ctx.shadowColor = '#11111155'
    ctx.beginPath()
    ctx.arc(x, y, radius * 1.2, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const lineWidth = Math.max(1.5, cell * .072) * scale
    ctx.beginPath()
    if (stone === 1) {
      ctx.moveTo(x - radius, y - radius)
      ctx.lineTo(x + radius, y + radius)
      ctx.moveTo(x + radius, y - radius)
      ctx.lineTo(x - radius, y + radius)
    } else {
      ctx.arc(x, y, radius, 0, Math.PI * 2)
    }
    if (theme.pieceOutline) {
      ctx.lineWidth = lineWidth + 2 * scale
      ctx.strokeStyle = theme.pieceOutline
      ctx.stroke()
    }
    ctx.lineWidth = lineWidth
    ctx.strokeStyle = stone === 1 ? theme.first : theme.second
    ctx.stroke()
  }
  ctx.restore()
}

export function drawThemePreview(canvas: HTMLCanvasElement, theme: BoardTheme): void {
  const view: View = { width: 120, height: 60, x: 0, y: 0, cell: 20,
    bounds: { minCol: 0, minRow: 0, width: 7, height: 4 } }
  const ctx = canvasContext(canvas, view, 2)
  if (!ctx) return
  drawGrid(ctx, view, theme)
  mark(ctx, theme, 1, 40, 40, view.cell)
  mark(ctx, theme, 2, 60, 40, view.cell)
  mark(ctx, theme, 1, 60, 20, view.cell)
}

export function drawPieces(
  ctx: CanvasRenderingContext2D, view: View, theme: BoardTheme, moves: readonly MoveRecord[], progress: number,
): void {
  const last = moves.at(-1)
  const { width, height, cell } = view
  for (const move of moves) {
    const { x, y } = pixelAt(view, move)
    if (x < -cell || x > width + cell || y < -cell || y > height + cell) continue
    if (move === last) {
      ctx.strokeStyle = theme.accent
      ctx.globalAlpha = .72
      ctx.lineWidth = Math.max(1, cell * .045)
      ctx.beginPath()
      ctx.arc(x, y, cell * .47, 0, Math.PI * 2)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    const scale = move === last && progress < 1
      ? 1 - .58 * Math.exp(-progress * 6) * Math.cos(progress * 11) : 1
    mark(ctx, theme, move.player, x, y, cell, scale)
  }
}

export function drawOverlay(ctx: CanvasRenderingContext2D, view: View, theme: BoardTheme, options: {
  readonly aim: Point | null; readonly hover: Point | null; readonly ghost: 1 | 2 | null;
  readonly markers?: readonly (Point & { label: string })[] | undefined
  readonly heatmap: readonly BoardHint[]; readonly hints: readonly BoardHint[]; readonly line: WinningLine | null;
}): void {
  const { cell, bounds } = view
  if (cell <= 0) return
  for (const hint of options.heatmap) {
    const { x, y } = pixelAt(view, hint)
    const glow = ctx.createRadialGradient(x, y, 0, x, y, cell * .55)
    const alpha = Math.round((.10 + hint.estimatedWinChance * .53) * 255).toString(16).padStart(2, '0')
    glow.addColorStop(0, theme.accent + alpha)
    glow.addColorStop(1, theme.accent + '00')
    ctx.fillStyle = glow
    ctx.fillRect(x - cell * .55, y - cell * .55, cell * 1.1, cell * 1.1)
  }
  options.hints.forEach((hint, index) => {
    const { x, y } = pixelAt(view, hint)
    ctx.fillStyle = theme.accent
    ctx.font = '600 ' + Math.max(10, cell * .4) + 'px ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(index + 1), x, y)
  })
  for (const marker of options.markers ?? []) {
    const { x, y } = pixelAt(view, marker)
    const size = Math.max(7, Math.min(16, cell * .25))
    ctx.save()
    ctx.beginPath()
    ctx.arc(x + cell * .23, y - cell * .25, size, 0, 2 * Math.PI)
    ctx.fillStyle = theme.accent
    ctx.fill()
    ctx.fillStyle = theme.base
    ctx.font = '700 ' + (size * 1.25) + 'px system-ui'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(marker.label, x + cell * .23, y - cell * .25)
    ctx.restore()
  }
  const selection = options.aim ?? options.hover
  if (selection && options.ghost) {
    const { x, y } = pixelAt(view, selection)
    ctx.save()
    ctx.strokeStyle = theme.accent
    ctx.lineWidth = 1
    ctx.globalAlpha = options.aim ? .48 : .22
    ctx.beginPath()
    ctx.moveTo(view.x, y)
    ctx.lineTo(view.x + (bounds.width - 1) * cell, y)
    ctx.moveTo(x, view.y)
    ctx.lineTo(x, view.y + (bounds.height - 1) * cell)
    ctx.stroke()
    ctx.globalAlpha = options.aim ? .95 : .45
    ctx.strokeRect(x - cell * .46, y - cell * .46, cell * .92, cell * .92)
    mark(ctx, theme, options.ghost, x, y, cell)
    ctx.restore()
  }
  if (options.line) {
    const start = pixelAt(view, options.line.start)
    const end = pixelAt(view, options.line.end)
    ctx.save()
    ctx.strokeStyle = theme.accent
    ctx.shadowColor = theme.accent
    ctx.shadowBlur = cell * .40
    ctx.lineWidth = Math.max(2, cell * .075)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(start.x, start.y)
    ctx.lineTo(end.x, end.y)
    ctx.stroke()
    ctx.restore()
  }
}
