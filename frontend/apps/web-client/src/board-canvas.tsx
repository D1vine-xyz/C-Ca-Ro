import { t } from './i18n'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import type { GameState, Point } from '@caro/game-core'
import type { Hint } from '@caro/ai-engine'
import {
  canvasContext, constrain, drawGrid, drawOverlay, drawPieces, homeCamera,
  pixelAt, pointAt, positionName, samePoint, themes, viewFor, zoomCamera,
} from '@caro/ui-kit'
import type { Camera, Pixel, ThemeName } from '@caro/ui-kit'

interface Props {
  readonly game: GameState
  readonly theme: ThemeName
  readonly round: number
  readonly enabled: boolean
  readonly confirmTouch: boolean
  readonly aim: Point | null
  readonly markers?: readonly (Point & { label: string })[] | undefined
  readonly hints: readonly Hint[]
  readonly heatmap: readonly Hint[]
  readonly onAim: (point: Point | null) => void
  readonly onMove: (point: Point) => void
}

const middle = (a: Pixel, b: Pixel): Pixel => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const distance = (a: Pixel, b: Pixel): number => Math.hypot(a.x - b.x, a.y - b.y)
const emptyHints: readonly Hint[] = []

export function BoardCanvas({ game, theme, round, enabled, confirmTouch, aim, hints, heatmap, markers, onAim, onMove }: Props) {
  const surface = useRef<HTMLDivElement>(null)
  const grid = useRef<HTMLCanvasElement>(null)
  const pieces = useRef<HTMLCanvasElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const pointers = useRef(new Map<number, { start: Pixel; point: Pixel; moved: boolean; pan: boolean }>())
  const space = useRef(false)
  const momentum = useRef(0)
  const pinch = useRef<{ focus: Pixel; speed: number; at: number } | null>(null)
  const lastAnimation = useRef({ at: 0, piece: game.moves.at(-1) })
  const [size, setSize] = useState({ width: 0, height: 0, ratio: 1 })
  const [camera, setCamera] = useState<Camera>(homeCamera)
  const [hover, setHover] = useState<Point | null>(null)
  const [cursor, setCursor] = useState<Point | null>(null)
  const [keyboard, setKeyboard] = useState(false)

  const themeData = themes[theme]
  const view = viewFor(size.width, size.height, game.board.bounds, camera)
  const last = game.moves.at(-1)
  const line = game.outcome?.kind === 'win' ? game.outcome.line : null
  const ghost = enabled ? game.turn?.stone ?? null : null
  const selectable = (point: Point | null): point is Point =>
    point !== null && enabled && game.board.contains(point.row, point.col) && game.board.stoneAt(point.row, point.col) === 0

  useEffect(() => {
    cancelAnimationFrame(momentum.current)
    pinch.current = null
    setCamera(homeCamera)
    setCursor(null)
    setHover(null)
    return () => cancelAnimationFrame(momentum.current)
  }, [round])

  useLayoutEffect(() => {
    const node = surface.current
    if (!node) return
    const measure = () => {
      const box = node.getBoundingClientRect()
      setSize({ width: box.width, height: box.height, ratio: Math.min(3, window.devicePixelRatio || 1) })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    window.addEventListener('resize', measure)
    measure()
    return () => { observer.disconnect(); window.removeEventListener('resize', measure) }
  }, [])

  useLayoutEffect(() => {
    const ctx = grid.current && canvasContext(grid.current, view, size.ratio)
    if (ctx) drawGrid(ctx, view, themeData)
  }, [size, camera, game.board.bounds, themeData])

  useLayoutEffect(() => {
    const canvas = pieces.current
    if (!canvas) return
    if (lastAnimation.current.piece !== last) lastAnimation.current = { at: performance.now(), piece: last }
    let frame = 0
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    function paint(at: number): void {
      if (!canvas) return
      const ctx = canvasContext(canvas, view, size.ratio)
      const progress = reduced ? 1 : Math.min(1, Math.max(0, (at - lastAnimation.current.at) / 230))
      if (ctx) drawPieces(ctx, view, themeData, game.moves, progress)
      if (last && progress < 1) frame = requestAnimationFrame(paint)
    }
    paint(performance.now())
    return () => cancelAnimationFrame(frame)
  }, [size, camera, game.board.bounds, game.moves, last, themeData])

  useLayoutEffect(() => {
    const ctx = overlay.current && canvasContext(overlay.current, view, size.ratio)
    const focus = keyboard ? cursor : hover
    if (ctx) drawOverlay(ctx, view, themeData, {
      aim: selectable(aim) ? aim : null, hover: selectable(focus) ? focus : null,
      ghost, hints: ghost ? hints : emptyHints, heatmap: ghost ? heatmap : emptyHints, line, markers,
    })
  }, [aim, camera, cursor, enabled, game.board, ghost, heatmap, hints, hover, keyboard, line, markers, size, themeData])

  useEffect(() => {
    const node = surface.current
    if (!node) return
    const zoom = (event: WheelEvent) => {
      event.preventDefault()
      const rect = node.getBoundingClientRect()
      if (event.deltaY === 0) return
      adjustZoom({ x: event.clientX - rect.left, y: event.clientY - rect.top }, event.deltaY < 0 ? 1.13 : 1 / 1.13)
    }
    const release = () => { space.current = false }
    node.addEventListener('wheel', zoom, { passive: false })
    window.addEventListener('keyup', release)
    window.addEventListener('blur', release)
    return () => {
      node.removeEventListener('wheel', zoom)
      window.removeEventListener('keyup', release)
      window.removeEventListener('blur', release)
    }
  }, [size, game.board.bounds])

  function adjustZoom(focus: Pixel, amount: number): void {
    setCamera((current) => zoomCamera(current, viewFor(size.width, size.height, game.board.bounds, current), focus, amount))
  }

  function pan(delta: Pixel, touch: boolean): void {
    setCamera((current) => {
      if (touch && current.zoom <= 1) return current
      const next = { ...current, x: current.x + delta.x, y: current.y + delta.y }
      return constrain(next, viewFor(size.width, size.height, game.board.bounds, next))
    })
  }

  function local(event: PointerEvent<HTMLDivElement>): Pixel {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  function down(event: PointerEvent<HTMLDivElement>): void {
    if (event.button !== 0 && event.button !== 2) return
    cancelAnimationFrame(momentum.current)
    const point = local(event)
    setKeyboard(false)
    pointers.current.set(event.pointerId, { start: point, point, moved: false, pan: event.button === 2 || space.current })
    if (pointers.current.size > 1) for (const pointer of pointers.current.values()) pointer.moved = true
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function move(event: PointerEvent<HTMLDivElement>): void {
    const point = local(event)
    const pointer = pointers.current.get(event.pointerId)
    if (!pointer) {
      if (event.pointerType === 'mouse') { setKeyboard(false); setHover(pointAt(view, point)) }
      return
    }
    const previous = pointer.point
    pointer.point = point
    if (distance(pointer.start, point) > 6) pointer.moved = true
    if (pointers.current.size > 1) {
      const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1]
      if (!other) return
      const before = Math.max(1, distance(previous, other.point))
      const factor = Math.max(.01, distance(point, other.point) / before)
      const previousFocus = middle(previous, other.point)
      const focus = middle(point, other.point)
      const at = performance.now()
      const elapsed = Math.max(16, at - (pinch.current?.at ?? at))
      pinch.current = { focus, speed: Math.max(-.002, Math.min(.002, Math.log(factor) / elapsed)), at }
      setCamera((current) => {
        const zoomed = zoomCamera(current, viewFor(size.width, size.height, game.board.bounds, current), previousFocus, factor)
        const next = { ...zoomed, x: zoomed.x + focus.x - previousFocus.x, y: zoomed.y + focus.y - previousFocus.y }
        return constrain(next, viewFor(size.width, size.height, game.board.bounds, next))
      })
    } else if (pointer.moved && (pointer.pan || event.pointerType === 'touch')) {
      cancelAnimationFrame(momentum.current)
      pan({ x: point.x - previous.x, y: point.y - previous.y }, event.pointerType === 'touch')
    }
  }

  function up(event: PointerEvent<HTMLDivElement>): void {
    const pointer = pointers.current.get(event.pointerId)
    pointers.current.delete(event.pointerId)
    const sample = pinch.current
    if (sample) {
      pinch.current = null
      if (performance.now() - sample.at < 85 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        let previousFrame = performance.now()
        function coast(at: number): void {
          if (!sample) return
          const speed = sample.speed * Math.exp(-(at - sample.at) / 70)
          if (Math.abs(speed) < .00012) return
          adjustZoom(sample.focus, Math.exp(speed * Math.min(34, at - previousFrame)))
          previousFrame = at
          momentum.current = requestAnimationFrame(coast)
        }
        momentum.current = requestAnimationFrame(coast)
      }
    }
    if (!pointer || pointer.moved || pointer.pan) return
    const point = pointAt(view, local(event))
    if (!selectable(point)) return
    if (event.pointerType === 'touch' && confirmTouch && !samePoint(aim, point)) onAim(point)
    else onMove(point)
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.code === 'Space') { event.preventDefault(); space.current = true; return }
    const bounds = game.board.bounds
    const focus = cursor ?? last ?? { row: bounds.minRow + Math.floor(bounds.height / 2), col: bounds.minCol + Math.floor(bounds.width / 2) }
    const offsets: Record<string, readonly [number, number]> = {
      ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0],
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (selectable(focus)) onMove(focus)
      return
    }
    const offset = offsets[event.key]
    if (!offset) return
    event.preventDefault()
    const row = Math.max(bounds.minRow, Math.min(bounds.minRow + bounds.height - 1, focus.row + offset[0]))
    const col = Math.max(bounds.minCol, Math.min(bounds.minCol + bounds.width - 1, focus.col + offset[1]))
    setCursor({ row, col })
    setKeyboard(true)
    if (camera.zoom > 1) {
      const target = pixelAt(view, { row, col })
      const margin = Math.max(12, view.cell * .65)
      const insetX = Math.max(margin, Math.min(view.width - margin, target.x))
      const insetY = Math.max(margin, Math.min(view.height - margin, target.y))
      if (insetX !== target.x || insetY !== target.y) pan({ x: insetX - target.x, y: insetY - target.y }, false)
    }
  }

  function recenter(): void {
    cancelAnimationFrame(momentum.current)
    if (!last || camera.zoom === 1) { setCamera(homeCamera); return }
    const point = pixelAt(view, last)
    const next = { ...camera, x: camera.x + view.width / 2 - point.x, y: camera.y + view.height / 2 - point.y }
    setCamera(constrain(next, view))
  }

  return <div className="board-shell">
    <div className="canvas-surface" data-testid="board" data-moves={game.moves.length} ref={surface}
      role="group" aria-label={t("Bàn cờ Caro")} aria-describedby="board-instructions" tabIndex={0}
      onContextMenu={(event) => event.preventDefault()} onPointerDown={down} onPointerMove={move} onPointerUp={up}
      onPointerCancel={(event) => { pointers.current.delete(event.pointerId); pinch.current = null }}
      onLostPointerCapture={(event) => pointers.current.delete(event.pointerId)} onPointerLeave={() => setHover(null)}
      onKeyDown={keyDown} onBlur={() => setKeyboard(false)}>
      <canvas ref={grid} aria-hidden="true" /><canvas ref={pieces} aria-hidden="true" /><canvas ref={overlay} aria-hidden="true" />
      <span className="sr-only" id="board-instructions">{t("Mũi tên chọn ô, Enter đánh quân. Trên màn hình cảm ứng, chạm ô rồi xác nhận.")}</span>
      <span className="sr-only" role="status">{keyboard && cursor ? positionName(cursor) + (selectable(cursor) ? ' ' + t("trống") : '') : ''}</span>
    </div>
    <div className="board-tools" aria-label={t("Khung nhìn")}>
      <button type="button" aria-label={t("Thu nhỏ")} disabled={camera.zoom === 1} onClick={() => adjustZoom({ x: view.width / 2, y: view.height / 2 }, 1 / 1.3)}>−</button>
      <span>{Math.round(camera.zoom * 100)}%</span>
      <button type="button" aria-label={t("Phóng to")} disabled={camera.zoom >= 4} onClick={() => adjustZoom({ x: view.width / 2, y: view.height / 2 }, 1.3)}>+</button>
      <button type="button" aria-label={t("Căn giữa nước mới nhất")} title={t("Căn giữa nước mới nhất")} onClick={recenter}>◎</button>
    </div>
  </div>
}
