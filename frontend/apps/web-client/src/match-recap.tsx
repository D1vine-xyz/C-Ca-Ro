import { t } from './i18n'
import { useEffect, useState } from 'react'
import type { GameState } from '@caro/game-core'
import { drawGrid, drawOverlay, drawPieces, homeCamera, monochrome, positionName, themes, viewFor } from '@caro/ui-kit'
import type { ThemeName } from '@caro/ui-kit'
import { Dialog, ruleLabels } from './dialogs'

export function recapImage(game: GameState, themeName: ThemeName, result: string): string {
  const theme = themes[themeName]
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 1120
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas unavailable')
  const last = game.moves.at(-1)
  const line = game.outcome?.kind === 'win' ? game.outcome.line : null
  const marks = last ? (last.player === 1 ? 'X' : 'O') + ' · ' + positionName(last) : ''
  context.fillStyle = monochrome.base
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = monochrome.labelColor
  context.font = '700 28px system-ui'
  context.fillText(t("CARO OMNI  /  SAU TRẬN"), 48, 62)
  context.fillStyle = monochrome.accent
  context.font = '700 44px system-ui'
  context.fillText(result, 48, 123, 864)
  const view = viewFor(864, 864, game.board.bounds, homeCamera)
  context.save()
  context.translate(48, 154)
  drawGrid(context, view, theme)
  drawPieces(context, view, theme, game.moves, 1)
  drawOverlay(context, view, theme, {aim: null, hover: null, ghost: null, hints: [], heatmap: [], line})
  context.restore()
  context.fillStyle = monochrome.labelColor
  context.font = '600 26px system-ui'
  context.textAlign = 'left'
  context.textBaseline = 'alphabetic'
  context.fillText(last ? (line ? t("Nước thắng") : t("Nước cuối")) + ' · ' + last.moveIndex + ' · ' + marks : t("Ván chưa có nước đi"), 48, 1064)
  context.textAlign = 'right'
  context.fillText(t(ruleLabels[game.config.rules.kind]), 912, 1064)
  return canvas.toDataURL('image/png')
}

export function MatchRecap({game, result, theme, close}: {game: GameState; result: string; theme: ThemeName; close: () => void}) {
  const [image, setImage] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    try { setImage(recapImage(game, theme, result)) } catch { setFailed(true) }
  }, [game, theme, result])
  return <Dialog name={t("Bản tin sau trận")} close={close}>
    {image && <div className="form-stack"><img className="recap-image" src={image} alt={t("Bàn cờ kết thúc ·") + ' ' + result} />
      <a className="recap-download" download="caro-ban-tin.png" href={image}>{t("Tải ảnh PNG")}</a></div>}
    {failed && <p role="alert">{t("Trình duyệt chưa xuất được ảnh bàn cờ.")}</p>}
  </Dialog>
}
