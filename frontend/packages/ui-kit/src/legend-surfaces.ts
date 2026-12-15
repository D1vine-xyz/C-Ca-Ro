// The illustrations share the grid's 600 × 600 design space.
export function moonlitKitsune(ctx: CanvasRenderingContext2D): void {
  ctx.save()
  const sky = ctx.createRadialGradient(531, 55, 9, 531, 55, 101)
  sky.addColorStop(0, '#e3d9fa72')
  sky.addColorStop(1, '#e3d9fa00')
  ctx.fillStyle = sky
  ctx.fillRect(423, 0, 177, 160)
  ctx.fillStyle = '#e9def8'
  ctx.beginPath()
  ctx.arc(531, 55, 21, 0, 2 * Math.PI)
  ctx.fill()

  ctx.fillStyle = '#a95e75b2'
  ctx.fill(new Path2D('M493 92 Q531 99 569 92 L565 99 Q533 105 497 99 Z M503 101 H510 L507 132 H501 Z M552 101 H559 L562 132 H556 Z M495 110 H567 V114 H495 Z'))
  ctx.strokeStyle = '#ba94cd8c'
  ctx.lineCap = 'round'
  ctx.lineWidth = 1.5
  // Nine tails spiral behind the fox. Both silhouettes stay at the edge of play.
  for (let tail = 0; tail < 9; tail++) {
    const tipX = 11 + tail * 10
    const tipY = 514 + (tail - 4) ** 2 * 1.5
    ctx.beginPath()
    ctx.moveTo(109, 582)
    ctx.bezierCurveTo(71, 584, tipX - 25, tipY + 32, tipX, tipY)
    ctx.stroke()
  }
  ctx.fillStyle = '#c8a4dc'
  ctx.fill(new Path2D('M71 589 Q78 577 95 574 L101 564 101 548 113 555 123 546 125 562 136 569 148 571 136 577 119 579 109 589 Z'))
  ctx.fillStyle = '#272042'
  ctx.fill(new Path2D('M119 564 L126 566 120 568 Z'))
  ctx.restore()
}

export function swordInStone(ctx: CanvasRenderingContext2D): void {
  ctx.save()
  // Receding firs frame the clearing without crossing the center of the grid.
  const fir = new Path2D('M0 -46 9 -30 5 -30 15 -16 10 -16 20 0 H3 V8 H-3 V0 H-20 L-10 -16 H-15 L-5 -30 H-9 Z')
  for (const [x, y, scale] of [[6, 562, 1.8], [40, 565, 1.45], [73, 575, .95], [105, 582, .7]] as const) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(scale, scale)
    ctx.fillStyle = x < 60 ? '#446d5075' : '#6e896866'
    ctx.fill(fir)
    ctx.restore()
  }
  ctx.fillStyle = '#55775766'
  ctx.fill(new Path2D('M0 550 Q61 548 109 572 T221 600 H0 Z'))

  const light = ctx.createRadialGradient(546, 77, 5, 546, 77, 83)
  light.addColorStop(0, '#fff0afcb')
  light.addColorStop(1, '#fff0af00')
  ctx.fillStyle = light
  ctx.fillRect(463, 0, 137, 160)
  ctx.fillStyle = '#577061'
  ctx.fill(new Path2D('M490 143 L512 114 547 110 573 117 597 147 572 156 508 155 Z'))
  ctx.fillStyle = '#899988'
  ctx.fill(new Path2D('M490 143 L512 114 547 110 573 117 562 130 530 132 519 149 Z'))
  ctx.strokeStyle = '#345043a8'
  ctx.lineWidth = 1.5
  ctx.stroke(new Path2D('M519 149 L530 132 548 127 542 115 M562 130 L573 140 572 156'))

  ctx.translate(547, 111)
  ctx.rotate(.23)
  ctx.fillStyle = '#e9efe3'
  ctx.fill(new Path2D('M-5 -69 H5 V-6 L0 6 -5 -6 Z'))
  ctx.fillStyle = '#8da49c'
  ctx.fill(new Path2D('M0 -69 H5 V-6 L0 6 Z'))
  ctx.fillStyle = '#6b4730'
  ctx.fillRect(-3.5, -87, 7, 16)
  ctx.fillStyle = '#956b32'
  ctx.fill(new Path2D('M-15 -74 Q0 -68 15 -74 L14 -67 Q0 -63 -14 -67 Z M0 -96 5 -92 3 -86 H-3 L-5 -92 Z'))
  ctx.restore()
}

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

export function roadwornShield(ctx: CanvasRenderingContext2D): void {
  // Shallow gouges catch the light on the edges of the steel plate.
  ctx.lineWidth = .8
  for (let nick = 0; nick < 65; nick++) {
    const along = (nick * 157) % 600
    const inset = 3 + (nick * 19) % 35
    const length = 3 + (nick * 7) % 23
    const x = nick % 2 === 0 ? along : 600 - along
    const y = nick % 3 === 0 ? inset : 600 - inset
    ctx.strokeStyle = nick % 4 === 0 ? '#f9e3b982' : '#705f4e4a'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + length, y - length * .36)
    ctx.stroke()
  }
  ctx.strokeStyle = '#736151aa'
  ctx.lineWidth = .85
  ctx.strokeRect(4.5, 4.5, 591, 591)

  const dust = ctx.createRadialGradient(36, 590, 2, 36, 590, 145)
  dust.addColorStop(0, '#aa815154')
  dust.addColorStop(1, '#aa815100')
  ctx.fillStyle = dust
  ctx.fillRect(0, 444, 182, 156)

  // Frayed tails and a faded pale stripe on the campaign pennant.
  ctx.fillStyle = '#865b47'
  ctx.fill(new Path2D('M6 0 H25 L24 34 21 31 20 41 16 33 10 44 10 34 6 38 Z'))
  ctx.fillStyle = '#d7bc95'
  ctx.fill(new Path2D('M12 0 H16 L15 31 12 35 Z'))

  ctx.save()
  ctx.translate(572, 564)
  ctx.rotate(-.12)
  const shield = new Path2D('M-22 -20 Q-9 -19 0 -25 Q9 -19 22 -20 L20 0 Q17 17 0 26 Q-17 17 -20 0 Z')
  const steel = ctx.createLinearGradient(-22, -18, 22, 23)
  steel.addColorStop(0, '#d9cbb1')
  steel.addColorStop(.4, '#968d78')
  steel.addColorStop(1, '#6e7168')
  ctx.fillStyle = steel
  ctx.fill(shield)
  ctx.strokeStyle = '#655e50'
  ctx.lineWidth = 1.8
  ctx.stroke(shield)
  ctx.save()
  ctx.clip(shield)
  ctx.fillStyle = '#935845'
  ctx.fillRect(-22, -26, 22, 54)
  ctx.fillStyle = '#dfca94'
  ctx.fill(new Path2D('M-22 1 L0 -12 22 1 V8 L0 -5 -22 8 Z'))
  ctx.strokeStyle = '#f0dfc07a'
  ctx.lineWidth = 1
  ctx.stroke(new Path2D('M0 -25 V25 M-14 8 l8 -5 M6 -7 l10 -6 M-8 14 l5 -3'))
  ctx.restore()
  for (const [x, y] of [[-17,-15],[17,-15],[0,19]] as const) {
    ctx.fillStyle = '#675d50'
    ctx.beginPath()
    ctx.arc(x, y, 1.7, 0, 2 * Math.PI)
    ctx.fill()
    ctx.fillStyle = '#ddcba6'
    ctx.fillRect(x - .7, y - .9, 1.2, .8)
  }
  ctx.restore()
}
