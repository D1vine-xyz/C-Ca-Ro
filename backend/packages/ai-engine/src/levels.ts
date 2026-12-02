export const difficulties = ['novice', 'casual', 'tactical', 'master', 'grandmaster'] as const
export type Difficulty = typeof difficulties[number]

export const levels = {
  novice: { maxDepth: 1, width: 8, timeBudgetMs: 300, cache: false, threatDepth: 0 },
  casual: { maxDepth: 2, width: 9, timeBudgetMs: 600, cache: false, threatDepth: 0 },
  tactical: { maxDepth: 4, width: 11, timeBudgetMs: 950, cache: true, threatDepth: 0 },
  master: { maxDepth: 6, width: 12, timeBudgetMs: 1500, cache: true, threatDepth: 2 },
  grandmaster: { maxDepth: 10, width: 14, timeBudgetMs: 3000, cache: true, threatDepth: 4 },
} as const satisfies Record<Difficulty, {
  maxDepth: number; width: number; timeBudgetMs: number; cache: boolean; threatDepth: number
}>
