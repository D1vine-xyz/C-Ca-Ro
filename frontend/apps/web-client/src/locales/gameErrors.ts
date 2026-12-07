import type { Translations } from './types'

export const gameErrors = {
  "Bàn cờ vượt giới hạn của chế độ CUDA.": ["Board exceeds the CUDA engine’s limits.","盤面がCUDAの対応範囲を超えています。","Le plateau dépasse les limites du moteur CUDA.","Das Brett überschreitet die Grenzen der CUDA-Engine.","棋盘超出 CUDA 引擎限制。"],
  "CUDA chưa phản hồi. Kiểm tra máy chủ cục bộ rồi thử lại.": ["CUDA did not respond. Check the local server and retry.","CUDAが応答しません。ローカルサーバーを確認して再試行してください。","CUDA ne répond pas. Vérifiez le serveur local et réessayez.","CUDA antwortet nicht. Prüfe den lokalen Server und versuche es erneut.","CUDA 未响应，请检查本地服务器后重试。"],
  "GPU đang bận. Thử lại nước này.": ["GPU is busy. Retry this move.","GPUが使用中です。もう一度お試しください。","Le GPU est occupé. Réessayez ce coup.","Die GPU ist ausgelastet. Versuche den Zug erneut.","GPU 正忙，请重试此步。"],
  "AlphaGomoku chưa trả được nước đi.": ["AlphaGomoku could not return a move.","AlphaGomokuが着手を返せませんでした。","AlphaGomoku n’a pas pu proposer de coup.","AlphaGomoku konnte keinen Zug liefern.","AlphaGomoku 未能返回着法。"],
  "Bàn cờ đã đạt giới hạn mở rộng.": ["Board expansion limit reached.","盤面をこれ以上広げられません。","Limite d’extension du plateau atteinte.","Das Brett kann nicht weiter wachsen.","棋盘已达扩展上限。"],
  "Đã hết giờ.": ["Time is up.","時間切れです。","Temps écoulé.","Die Zeit ist abgelaufen.","时间到。"],
  "Đã có lời đề nghị hòa.": ["A draw offer is already pending.","すでに引き分けの提案があります。","Une proposition de nulle est déjà en cours.","Ein Remisangebot liegt bereits vor.","已有待处理的和棋提议。"],
  "Ván này đã kết thúc.": ["This game is over.","この対局は終了しました。","Cette partie est terminée.","Diese Partie ist vorbei.","本局已结束。"],
  "Thời gian nước đi không hợp lệ.": ["Invalid move time.","着手時刻が無効です。","Temps du coup invalide.","Ungültige Zugzeit.","落子时间无效。"],
  "Chưa có lời đề nghị hòa.": ["No draw has been offered.","引き分けの提案はありません。","Aucune nulle proposée.","Es liegt kein Remisangebot vor.","尚无人提和。"],
  "Ô này đã có quân.": ["This cell is occupied.","このマスにはすでに石があります。","Cette case est occupée.","Dieses Feld ist belegt.","此格已有棋子。"],
  "Ô này nằm ngoài bàn.": ["This cell is outside the board.","このマスは盤外です。","Cette case est hors du plateau.","Dieses Feld liegt außerhalb des Bretts.","此格超出棋盘。"],
  "Hãy hoàn tất bước khai cuộc trước.": ["Finish the opening first.","先に序盤の手順を終えてください。","Terminez d’abord l’ouverture.","Schließe zuerst die Eröffnung ab.","请先完成开局步骤。"],
  "Chưa đến lượt.": ["It is not your turn.","まだ手番ではありません。","Ce n’est pas votre tour.","Du bist nicht am Zug.","还没轮到你。"],
} satisfies Record<string, Translations>
