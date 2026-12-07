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

function blossom(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, angle: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(size, size)
  for (let petal = 0; petal < 5; petal++) {
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.bezierCurveTo(-4, -3, -5, -9, -1.4, -9.5)
    ctx.lineTo(0, -7.8)
    ctx.lineTo(1.4, -9.5)
    ctx.bezierCurveTo(5, -9, 4, -3, 0, 0)
    ctx.fillStyle = '#e68ea4'
    ctx.fill()
    ctx.rotate(2 * Math.PI / 5)
  }
  ctx.fillStyle = '#9e5869'
  ctx.beginPath()
  ctx.arc(0, 0, 1.5, 0, 2 * Math.PI)
  ctx.fill()
  ctx.restore()
}

export function cherryBlossoms(ctx: CanvasRenderingContext2D): void {
  ctx.strokeStyle = '#9c6a6980'
  ctx.lineCap = 'round'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(610, 538)
  ctx.bezierCurveTo(585, 554, 560, 585, 486, 606)
  ctx.moveTo(559, 581)
  ctx.quadraticCurveTo(552, 562, 555, 550)
  ctx.moveTo(537, 588)
  ctx.quadraticCurveTo(521, 581, 510, 578)
  ctx.stroke()
  blossom(ctx, 555, 550, .92, -.25)
  blossom(ctx, 558, 572, .65, .2)
  blossom(ctx, 512, 579, 1.02, .27)
  blossom(ctx, 581, 559, 1.2, -.5)
  blossom(ctx, 497, 598, .58, .73)
  blossom(ctx, 13, 20, 1.12, .28)
  blossom(ctx, 32, 10, .66, -.45)
}

export function oceanWaves(ctx: CanvasRenderingContext2D): void {
  // Offset rows of scallops form a seigaiha wave along the lower shoreline.
  ctx.lineWidth = 1.5
  for (let row = 0; row < 3; row++) {
    const y = 559 + row * 23
    const offset = row % 2 === 0 ? 0 : 25
    for (let x = offset - 50; x <= 650; x += 50) {
      ctx.strokeStyle = row === 0 ? '#7ec8cb1c' : '#95e3de50'
      ctx.fillStyle = row === 0 ? '#35798624' : '#205766'
      ctx.beginPath()
      ctx.arc(x, y, 25, Math.PI, Math.PI * 2)
      ctx.fill()
      for (const radius of [9, 17, 25]) {
        ctx.beginPath()
        ctx.arc(x, y, radius, Math.PI, Math.PI * 2)
        ctx.stroke()
      }
    }
  }
  ctx.strokeStyle = '#bbefdf66'
  for (let line = 0; line < 3; line++) {
    const y = 11 + line * 5
    ctx.beginPath()
    ctx.moveTo(484 + line * 11, y)
    ctx.bezierCurveTo(515, y - 7, 537, y + 8, 559, y)
    ctx.bezierCurveTo(574, y - 4, 593, y + 2, 605, y - 6)
    ctx.stroke()
  }
}

function mapleLeaf(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, angle: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(size, size)
  const edge = [[0,-21],[3,-13],[6,-15],[5,-5],[12,-10],[13,-6],[20,-7],
    [17,-1],[20,0],[9,7],[11,10],[1,9],[0,16],[-1,16],[-1,9],[-11,10],
    [-9,7],[-20,0],[-17,-1],[-20,-7],[-13,-6],[-12,-10],[-5,-5],[-6,-15],[-3,-13]] as const
  ctx.fillStyle = '#be69397d'
  ctx.beginPath()
  for (const [px, py] of edge) ctx.lineTo(px, py)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = '#94533099'
  ctx.lineWidth = .8
  ctx.beginPath()
  ctx.moveTo(0, 12)
  ctx.lineTo(0, -16)
  ctx.moveTo(-12, -3)
  ctx.lineTo(0, 6)
  ctx.lineTo(13, -4)
  ctx.stroke()
  ctx.restore()
}

export function mapleLeaves(ctx: CanvasRenderingContext2D): void {
  mapleLeaf(ctx, 566, 24, 1.35, .56)
  mapleLeaf(ctx, 526, 14, .65, -.72)
  mapleLeaf(ctx, 589, 64, .55, .93)
  mapleLeaf(ctx, 21, 564, .97, -.62)
  mapleLeaf(ctx, 55, 583, 1.15, .26)
  mapleLeaf(ctx, 90, 590, .52, 1.02)
}

function snowflake(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, angle: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(radius, radius)
  ctx.lineWidth = .055
  ctx.lineCap = 'round'
  ctx.strokeStyle = '#769bb3b0'
  ctx.beginPath()
  for (let arm = 0; arm < 6; arm++) {
    ctx.moveTo(0, 0)
    ctx.lineTo(0, -1)
    for (const level of [.38, .65]) {
      ctx.moveTo(-.18, -level - .18)
      ctx.lineTo(0, -level)
      ctx.lineTo(.18, -level - .18)
    }
    ctx.rotate(Math.PI / 3)
  }
  ctx.stroke()
  ctx.restore()
}

export function snowCrystals(ctx: CanvasRenderingContext2D): void {
  snowflake(ctx, 572, 30, 26, .13)
  snowflake(ctx, 528, 12, 10, .48)
  snowflake(ctx, 591, 74, 8, .18)
  snowflake(ctx, 25, 568, 20, -.25)
  snowflake(ctx, 60, 585, 13, .3)
  snowflake(ctx, 96, 592, 6, .6)
}
