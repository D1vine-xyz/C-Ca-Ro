import type { Translations } from './types'

export const welcomeHelp = {
  'Luật chơi': ['How to play', '遊び方', 'Règles du jeu', 'Spielregeln', '游戏规则'],
  'Trong ván thường, X đi trước. Hai bên lần lượt đặt quân vào ô trống và tìm cách nối hàng ngang, dọc hoặc chéo.': [
    'In a regular game, X goes first. Take turns placing a mark in an empty square and try to form a horizontal, vertical or diagonal line.',
    '通常はXが先手です。交互に空いているマスに印を置き、縦・横・斜めに並べます。',
    'Dans une partie classique, X commence. Posez chacun votre tour sur une case libre pour former une ligne horizontale, verticale ou diagonale.',
    'In einer normalen Partie beginnt X. Setzt abwechselnd auf freie Felder und versucht, eine waagerechte, senkrechte oder diagonale Reihe zu bilden.',
    '普通对局由 X 先手。双方轮流在空格落子，尝试横向、纵向或斜向连成一线。',
  ],
  'Mặc định, đúng 5 quân liền thắng nếu không bị chặn cả hai đầu. Trong cài đặt ván, bạn có thể cho phép chuỗi dài hơn hoặc tính mép bàn là đầu chặn.': [
    'By default, exactly five in a row wins unless both ends are blocked. In the game settings you can allow longer lines or count the board edge as a blocked end.',
    '標準設定では、ちょうど五つ並び、両端をふさがれていなければ勝ちです。六つ以上を認めたり、盤の端をふさがれた端として数えたりできます。',
    'Par défaut, exactement cinq pions alignés gagnent si les deux extrémités ne sont pas bloquées. Les réglages permettent les lignes plus longues ou de compter le bord comme un blocage.',
    'Standardmäßig gewinnen genau fünf in einer Reihe, solange nicht beide Enden blockiert sind. Längere Reihen und blockierende Brettränder lassen sich in den Partieeinstellungen erlauben.',
    '默认恰好连成五子且两端未同时被堵才获胜。可在对局设置中允许长连，或将棋盘边缘视为堵住的一端。',
  ],
  'Nối từ 5 quân trở lên là thắng, kể cả khi hai đầu của hàng bị chặn.': [
    'Five or more in a row wins, even when both ends are blocked.',
    '五つ以上並べれば、両端をふさがれていても勝ちです。',
    'Cinq pions alignés ou plus gagnent, même si les deux extrémités sont bloquées.',
    'Fünf oder mehr in einer Reihe gewinnen auch bei zwei blockierten Enden.',
    '连成五子或更多即获胜，即使两端都被堵住。',
  ],
  'Chỉ đúng 5 quân liền mới thắng. Chuỗi 6 quân trở lên không tính.': [
    'Only exactly five in a row wins. Lines of six or more do not count.',
    'ちょうど五つ並べたときだけ勝ちです。六つ以上は数えません。',
    'Il faut aligner exactement cinq pions. Les lignes de six ou plus ne comptent pas.',
    'Nur genau fünf in einer Reihe gewinnen. Sechs oder mehr zählen nicht.',
    '恰好五子相连才获胜，六子以上的长连不计。',
  ],
  'Người đầu đặt 2 X và 1 O. Người thứ hai chọn màu hoặc đặt thêm 1 X và 1 O rồi để người đầu chọn. Sau khai cuộc, đúng 5 quân là thắng.': [
    'The first player places two Xs and one O. The second player chooses a side or places one more X and O and lets the first player choose. After the opening, exactly five wins.',
    '先手がXを二つとOを一つ置きます。後手は色を選ぶか、XとOを一つずつ足して先手に色を選ばせます。開局後はちょうど五つで勝ちです。',
    'Le premier joueur pose deux X et un O. Le second choisit un camp ou ajoute un X et un O, puis laisse le premier choisir. Après l’ouverture, il faut aligner exactement cinq pions.',
    'Der erste Spieler setzt zwei X und ein O. Der zweite wählt eine Seite oder setzt ein weiteres X und O und lässt den ersten wählen. Nach der Eröffnung gewinnen genau fünf.',
    '先手先摆两个 X 和一个 O。后手可以选边，也可以再摆一个 X 和一个 O，让先手选边。开局后恰好连成五子即获胜。',
  ],
} as const satisfies Record<string, Translations>
