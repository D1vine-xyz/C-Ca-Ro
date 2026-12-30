import type { Translations } from './types'

export const stats = {
  '7 ngày qua': ['Last 7 days', '過去7日間', '7 derniers jours', 'Letzte 7 Tage', '近7天'],
  'Tổng thời gian chơi': ['Total play time','総対局時間','Temps de jeu total','Gesamtspielzeit','总对局时长'],
  'Phong độ Elo': ['Elo trend','レート推移','Évolution Elo','Elo-Verlauf','等级分走势'],
  'Đối đầu gần đây': ['Recent opponents','最近の対戦相手','Adversaires récents','Letzte Gegner','最近对手'],
  'Đối thủ': ['Opponent','対戦相手','Adversaire','Gegner','对手'],
} satisfies Record<string, Translations>
