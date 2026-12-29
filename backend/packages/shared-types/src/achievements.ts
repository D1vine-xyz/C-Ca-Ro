import { z } from 'zod'

const key = z.enum(['first', 'streak', 'puzzles', 'analyst', 'duels', 'days', 'games', 'elo'])
export const equipSchema = z.strictObject({ title: key.nullable(), frame: key.nullable() })
export const achievementSchema = equipSchema.extend({
  username: z.string(),
  awards: z.array(z.strictObject({
    id: key, count: z.int().nonnegative(), target: z.int().positive(), unlocked: z.boolean(),
  })).length(key.options.length),
})
