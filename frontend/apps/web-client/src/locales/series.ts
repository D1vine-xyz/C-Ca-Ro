import type { Translations } from './types'

export const series = {
  'Thời gian': ['Time', '時間', 'Durée', 'Dauer', '时长'],
  'Thể thức': ['Format', '対局形式', 'Format', 'Format', '赛制'],
  'Một ván': ['Single game', '一局', 'Une partie', 'Ein Spiel', '单局'],
  'Thắng trước {n} ván': ['First to {n} wins', '{n}勝先取', 'Première personne à {n} victoires', 'Wer zuerst {n} Spiele gewinnt', '先胜 {n} 局'],
  'Ván {n}': ['Game {n}', '第{n}局', 'Partie {n}', 'Spiel {n}', '第 {n} 局'],
  '{name} thắng loạt đấu': ['{name} wins the series', '{name} がシリーズ勝利', '{name} remporte la série', '{name} gewinnt die Serie', '{name} 赢得系列赛'],
  'Loạt đấu đã hủy': ['Series abandoned', 'シリーズ中止', 'Série annulée', 'Serie abgebrochen', '系列赛已取消'],
  'Bỏ cuộc': ['Forfeit', '棄権', 'Forfait', 'Aufgabe', '弃权'],
  '{name} đã sẵn sàng': ['{name} is ready', '{name} の準備ができました', '{name} est prêt', '{name} ist bereit', '{name} 已准备好'],
  'Đổi bên mỗi ván. Hòa không tính điểm.': ['Switch sides each game. Draws earn no points.', '対局ごとに先後交代。引き分けは加点なし。', 'Les côtés alternent. Un nul ne rapporte aucun point.', 'Seitenwechsel nach jedem Spiel. Keine Punkte bei Remis.', '每局交换先后手，和棋不计分。'],
  'Rời phòng sẽ xử thua cả loạt đấu. Vẫn rời?': ['Leaving forfeits the series. Leave anyway?', '退出するとシリーズ敗退です。退出しますか？', 'Quitter donne la série à votre adversaire. Confirmer ?', 'Beim Verlassen verlierst du die Serie. Fortfahren?', '离开将判整场系列赛负。仍要离开吗？'],
  'Sẵn sàng': ['Ready', '準備完了', 'Prêt', 'Bereit', '准备'],
  'Hủy sẵn sàng': ['Cancel ready', '準備解除', 'Annuler', 'Zurücknehmen', '取消准备'],
  'Bắt đầu ván tiếp': ['Start next game', '次の対局を開始', 'Partie suivante', 'Nächstes Spiel starten', '开始下一局'],
  'Mời đấu loạt mới': ['Offer a new series', '新シリーズを提案', 'Proposer une autre série', 'Neue Serie anbieten', '邀请再赛一轮'],
  'Đấu loạt mới': ['Play a new series', '新シリーズを開始', 'Nouvelle série', 'Neue Serie spielen', '开始新系列赛'],
} satisfies Record<string, Translations>
