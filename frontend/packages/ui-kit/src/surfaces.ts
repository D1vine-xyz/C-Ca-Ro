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

export function notebookPaper(ctx: CanvasRenderingContext2D): void {
  ctx.strokeStyle = '#c96d7180'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (const x of [14, 17]) {
    ctx.moveTo(x, 0)
    ctx.lineTo(x, 600)
  }
  ctx.stroke()
  for (let y = 46; y < 600; y += 74) {
    ctx.fillStyle = '#cec9b7'
    ctx.beginPath()
    ctx.arc(6, y, 2.8, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#aaa58f'
    ctx.beginPath()
    ctx.arc(6, y, 2.8, Math.PI, Math.PI * 2)
    ctx.fill()
  }
  // Fold the top corner inside the coordinate gutter.
  ctx.fillStyle = '#e4dcc4'
  ctx.beginPath()
  ctx.moveTo(566, 0)
  ctx.lineTo(600, 0)
  ctx.lineTo(600, 34)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = '#bcb29a'
  ctx.beginPath()
  ctx.moveTo(566, 0)
  ctx.quadraticCurveTo(583, 12, 600, 34)
  ctx.stroke()
}

export function woodGrain(ctx: CanvasRenderingContext2D): void {
  const knotX = 465
  const knotY = 118
  for (let strand = 0; strand < 64; strand++) {
    const y = strand * 10 + 3 * Math.sin(strand * 4.7)
    ctx.lineWidth = .6 + .75 * (1 + Math.sin(strand * 2.1))
    ctx.strokeStyle = strand % 3 === 0 ? '#fff1c92e' : '#804a2924'
    ctx.beginPath()
    for (let x = -10; x <= 610; x += 10) {
      const wave = 3.6 * Math.sin(x / 74 + strand * .19) + 1.5 * Math.sin(x / 28 + strand * .3)
      const bend = 16 * Math.exp(-((x - knotX) ** 2 / 4800 + (y - knotY) ** 2 / 800)) * Math.sign(y - knotY)
      ctx.lineTo(x, y + wave + bend)
    }
    ctx.stroke()
  }
  ctx.lineWidth = 1
  ctx.strokeStyle = '#82452343'
  for (const radius of [6, 13, 22]) {
    ctx.beginPath()
    ctx.ellipse(knotX, knotY, radius, radius * .27, -.06, 0, 2 * Math.PI)
    ctx.stroke()
  }
}

export function registrationMarks(ctx: CanvasRenderingContext2D): void {
  ctx.strokeStyle = '#85898c'
  ctx.lineWidth = 1
  for (let corner = 0; corner < 4; corner++) {
    ctx.beginPath()
    ctx.moveTo(10.5, 34)
    ctx.lineTo(10.5, 10.5)
    ctx.lineTo(34, 10.5)
    ctx.stroke()
    ctx.translate(600, 0)
    ctx.rotate(Math.PI / 2)
  }
}
