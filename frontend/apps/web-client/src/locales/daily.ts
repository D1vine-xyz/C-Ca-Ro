import type { Translations } from './types'

export const daily = {
  'Thế cờ hôm nay': ['Daily puzzle', '今日の問題', 'Défi du jour', 'Tagesaufgabe', '每日棋题'],
  'Dễ': ['Easy', '初級', 'Facile', 'Einfach', '简单'],
  'Vừa': ['Medium', '中級', 'Moyen', 'Mittel', '中等'],
  'Khó': ['Hard', '上級', 'Difficile', 'Schwer', '困难'],
  'X thắng ngay ở đâu?': ['Where can X win now?', 'X の勝ち手は？', 'Où X peut-il gagner immédiatement ?', 'Wo gewinnt X sofort?', 'X 下在哪能立即获胜？'],
  'Dùng X chặn mọi nước thắng của O.': ['Block all immediate O wins with X.', 'X で O の勝ち手をすべて防ごう。', 'Avec X, bloquez tous les gains immédiats de O.', 'Blockiere mit X alle direkten Siege von O.', '用 X 封堵 O 的所有立即获胜点。'],
  'Tạo hai ô thắng cho X ở lượt sau.': ['Create two winning moves for X next turn.', 'X の次の勝ち手を2つ作ろう。', 'Créez deux cases gagnantes pour X au prochain tour.', 'Schaffe für X zwei Gewinnzüge für die nächste Runde.', '让 X 下一步有两个获胜点。'],
  'Dùng X phá bẫy nước đôi của O.': ['Use X to prevent O’s fork.', 'X で O の両取りを防ごう。', 'Avec X, empêchez O de créer une double menace.', 'Verhindere mit X die Doppelbedrohung von O.', '用 X 破坏 O 的双杀。'],
  '{n} lần thử': ['{n} attempts', '{n} 回挑戦', 'Essais · {n}', 'Versuche · {n}', '尝试 {n} 次'],
  '{n} điểm': ['{n} pts', '{n} 点', '{n} pts', '{n} Pkt.', '{n} 分'],
  'Đúng rồi!': ['Solved!', '正解！', 'Bravo !', 'Gelöst!', '答对了！'],
  'Thử một ô khác nhé.': ['Try another square.', '別のマスを試そう。', 'Essayez une autre case.', 'Versuche ein anderes Feld.', '试试另一个位置。'],
  'Chia sẻ kết quả': ['Share result', '結果を共有', 'Partager le résultat', 'Ergebnis teilen', '分享成绩'],
  'Đã sao chép kết quả.': ['Result copied.', '結果をコピーしました。', 'Résultat copié.', 'Ergebnis kopiert.', '成绩已复制。'],
  'Top 10 hôm nay': ['Top 10 today', '今日の上位10人', 'Top 10 du jour', 'Top 10 heute', '今日前十'],
  'Bài đã giải': ['Solved puzzles', '解いた問題', 'Défis résolus', 'Gelöste Aufgaben', '已解棋题'],
  'Chưa có kết quả.': ['No results yet.', 'まだ結果はありません。', 'Pas encore de résultat.', 'Noch keine Ergebnisse.', '暂无成绩。'],
  'Điểm = 1.000 ÷ số lần thử. Bằng điểm, ai nhanh hơn sẽ xếp trên.': ['Points = 1,000 ÷ attempts. Faster times break ties.', '得点は1000÷挑戦回数。同点なら早い方が上位。', 'Points = 1 000 ÷ essais. Le temps départage les ex æquo.', 'Punkte = 1.000 ÷ Versuche. Bei Gleichstand zählt die Zeit.', '分数 = 1,000 ÷ 尝试次数。同分用时少者优先。'],
  'Đổi bài lúc 0 giờ Việt Nam.': ['New puzzles at midnight in Vietnam.', 'ベトナム時間の午前0時に更新。', 'Nouveaux défis à minuit au Vietnam.', 'Neue Aufgaben um Mitternacht in Vietnam.', '越南时间零点更新。'],
} satisfies Record<string, Translations>
