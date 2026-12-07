// Decorative paths are drawn once on the static grid layer, in a 600 × 600 design space.
export function nightSky(ctx: CanvasRenderingContext2D): void {
  const halo = ctx.createRadialGradient(555, 35, 4, 555, 35, 158)
  halo.addColorStop(0, '#6296ad45')
  halo.addColorStop(1, '#6296ad00')
  ctx.fillStyle = halo
  ctx.fillRect(395, 0, 205, 198)
  const stars = [[456, 12], [492, 25], [513, 13], [548, 40], [575, 20], [594, 56]] as const
  ctx.strokeStyle = '#9fdce257'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (const [x, y] of stars) ctx.lineTo(x, y)
  ctx.stroke()
  ctx.fillStyle = '#c8f4ed'
  for (const [x, y] of stars) {
    ctx.beginPath()
    ctx.arc(x, y, 1.65, 0, 2 * Math.PI)
    ctx.fill()
  }
  ctx.strokeStyle = '#65c7ba52'
  for (const radius of [52, 66, 83]) {
    ctx.beginPath()
    ctx.ellipse(7, 600, radius * 1.5, radius, -.4, Math.PI, 2 * Math.PI)
    ctx.stroke()
  }
}
