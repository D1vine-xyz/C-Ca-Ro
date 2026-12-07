// The illustrations share the grid's 600 × 600 design space.
export function eclipsedKeep(ctx: CanvasRenderingContext2D): void {
  const halo = ctx.createRadialGradient(576, 47, 8, 576, 47, 110)
  halo.addColorStop(0, '#e790815e')
  halo.addColorStop(.5, '#b2658b32')
  halo.addColorStop(1, '#b2658b00')
  ctx.fillStyle = halo
  ctx.fillRect(462, 0, 138, 158)

  ctx.save()
  ctx.translate(576, 47)
  ctx.strokeStyle = '#d69c8aab'
  ctx.lineWidth = .9
  for (let ray = 0; ray < 16; ray++) {
    ctx.beginPath()
    ctx.moveTo(0, -23)
    ctx.lineTo(0, ray % 4 === 0 ? -34 : -26)
    ctx.stroke()
    ctx.rotate(Math.PI / 8)
  }
  ctx.fillStyle = '#e1a18e'
  ctx.beginPath()
  ctx.arc(0, 0, 18.5, 0, 2 * Math.PI)
  ctx.fill()
  ctx.fillStyle = '#221725'
  ctx.beginPath()
  ctx.arc(-1.4, -.9, 17.4, 0, 2 * Math.PI)
  ctx.fill()
  ctx.restore()

  // Two receding ridgelines lead into the keep below the playing field.
  ctx.fillStyle = '#574058'
  ctx.fill(new Path2D('M0 558 L27 562 49 548 60 553 76 544 86 554 108 561 129 552 148 565 171 559 191 569 218 565 249 582 288 579 331 600 H0 Z'))
  ctx.fillStyle = '#322738'
  ctx.fill(new Path2D('M0 572 L32 564 60 577 83 573 109 578 134 569 154 577 181 573 204 582 228 577 256 588 301 588 352 600 H0 Z'))

  ctx.save()
  ctx.translate(37, 2)
  const keep = new Path2D('M0 577 L16 569 V546 L13 547 20 526 27 547 24 546 V562 L34 557 V534 L31 535 41 509 51 535 48 534 V553 L56 550 V539 L60 539 V545 H66 V537 H70 V551 L79 556 V540 L76 541 83 522 90 541 87 540 V561 L98 565 V552 H103 V559 H109 V552 H114 V570 L133 577 162 581 193 592 224 595 241 600 H0 Z')
  ctx.fillStyle = '#181320'
  ctx.fill(keep)
  ctx.strokeStyle = '#b18caa83'
  ctx.lineWidth = .9
  ctx.stroke(keep)
  ctx.fillStyle = '#edb38a'
  for (const [x, y] of [[39, 539], [81, 547], [18, 551]] as const) {
    ctx.fillRect(x, y, 2, 5)
  }
  ctx.restore()
}
