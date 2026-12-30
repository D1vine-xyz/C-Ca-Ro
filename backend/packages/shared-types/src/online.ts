import { z } from 'zod'
import { gameConfigSchema, gameRecordSchema, seatSchema, stoneSchema } from './index.js'
import type { GameRecord } from './index.js'

export const roomCodeSchema = z.string().trim().toUpperCase().regex(/^[A-Z2-9]{6}$/)
export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
export const playerNameMaxLength = 32
export const playerNameSchema = z.string().trim().min(1).max(playerNameMaxLength)
  .regex(/^[\p{L}\p{M}\p{P}\p{S}\p{Zs}]+$/u)
  .refine(name => !/[\p{Emoji_Presentation}\uFE0F\u20E3]/u.test(name))
const millis = z.int().nonnegative()
const password = z.string().max(64)
const emotes = ['wave', 'nice', 'thanks', 'gg'] as const

export const onlineConfigSchema = gameConfigSchema.omit({ randomSeed: true }).extend({
  board: z.strictObject({ kind: z.literal('fixed'), size: z.literal([15, 19, 20]) }),
})
export const guestSchema = z.strictObject({
  id: z.uuid(), username: z.string().min(1).max(playerNameMaxLength), eloRating: z.int(),
  wins: z.int().nonnegative(), losses: z.int().nonnegative(), draws: z.int().nonnegative(),
})
export const guestTicketSchema = z.strictObject({ token: tokenSchema, profile: guestSchema })
export const recoveryCodeSchema = z.string().max(64).trim().toUpperCase().transform(s => s.replace(/[- ]/g, '')).pipe(z.string().regex(/^[0-9A-F]{32}$/))
export const recoveryGrantSchema = z.strictObject({ code: recoveryCodeSchema })
export const resetPasswordSchema = z.strictObject({
  email: z.email().max(254).toLowerCase(), code: recoveryCodeSchema, password: z.string().min(8).max(128),
})
export const successSchema = z.strictObject({ ok: z.literal(true) })
export const accountResponseSchema = z.strictObject({
  account: z.strictObject({ username: z.string(), email: z.email() }).nullable(),
})
export const nativeAccountResponseSchema = z.strictObject({
  account: accountResponseSchema.shape.account.unwrap(), sessionToken: tokenSchema,
})
export const avatarPrefix = 'data:image/jpeg;base64,'
export const avatarMaxLength = 96 * 1024
export const accountAvatarSchema = z.strictObject({
  avatar: z.string().max(avatarMaxLength).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/).nullable(),
})
export const matchSummarySchema = z.strictObject({
  firstAvatar: accountAvatarSchema.shape.avatar,
  secondAvatar: accountAvatarSchema.shape.avatar,
  after: z.number().int(),
  delta: z.number().int(),
})
export type MatchSummary = z.infer<typeof matchSummarySchema>

const gameIntent = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('place'), row: z.int(), col: z.int() }),
  z.strictObject({ type: z.literal('choose-color'), stone: stoneSchema }),
  z.strictObject({ type: z.literal('extend-opening') }),
  z.strictObject({ type: z.literal('offer-draw') }),
  z.strictObject({ type: z.literal('accept-draw') }),
  z.strictObject({ type: z.literal('resign') }),
])
const cell = z.strictObject({ row: z.int(), col: z.int() })
const guessResult = z.strictObject({
  move: cell,
  total: z.int().min(0).max(64),
  correct: z.int().min(0).max(64),
  votes: z.array(cell.extend({ count: z.int().min(1).max(64) })).max(64),
})
const chatPayload = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('text'), text: z.string().trim().min(1).max(200) }),
  z.strictObject({ kind: z.literal('emote'), emote: z.enum(emotes) }),
])
export const bestOfSchema = z.literal([1, 3, 5])
export type BestOf = z.infer<typeof bestOfSchema>
export const publicRoomNameSchema = z.string().trim().min(1).max(40).regex(/^[^\p{Cc}\p{Cf}]+$/u)
export const publicRoomsSchema = z.array(z.strictObject({
  code: roomCodeSchema, name: publicRoomNameSchema, host: guestSchema.shape.username, elo: z.int(),
  config: onlineConfigSchema, bestOf: bestOfSchema, status: z.enum(['waiting', 'playing', 'paused']),
  spectators: z.int().min(0).max(64), watch: z.boolean(),
})).max(500)
export type PublicRoom = z.infer<typeof publicRoomsSchema>[number]
export const onlineCommandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('create'), config: onlineConfigSchema, password, spectators: z.boolean(),
    bestOf: bestOfSchema.optional(), publicName: publicRoomNameSchema.optional() })
    .refine(input => input.publicName === undefined || !input.password),
  z.strictObject({ type: z.literal('join'), code: roomCodeSchema, password, role: z.enum(['player', 'spectator']) }),
  z.strictObject({ type: z.literal('rematch'), roomId: z.uuid(), offer: z.uuid().nullable(),
    action: z.enum(['offer', 'cancel', 'accept']) }),
  z.strictObject({ type: z.literal('leave'), roomId: z.uuid() }),
  z.strictObject({ type: z.literal('queue'), enabled: z.boolean() }),
  z.strictObject({
    type: z.literal('move'), seqId: z.int().positive(), roomId: z.uuid(),
    position: z.int().nonnegative().optional(), intent: gameIntent,
  }),
  z.strictObject({ type: z.literal('guess'), roomId: z.uuid(), position: z.int().nonnegative(), cell }),
  z.strictObject({ type: z.literal('chat'), roomId: z.uuid(), message: chatPayload }),
])

export const statusSchema = z.enum(['waiting', 'playing', 'paused', 'finished'])
export const resultSchema = z.strictObject({
  winner: seatSchema.nullable(), reason: z.enum(['five', 'timeout', 'full', 'agreement', 'disconnect', 'resign', 'abandoned']),
})
export const chatMessageSchema = z.strictObject({
  id: z.uuid(), sender: z.string().min(1).max(playerNameMaxLength), at: millis, message: chatPayload,
})
const playerSchema = z.strictObject({ profile: guestSchema, connected: z.boolean() })
export const roomSnapshotSchema = z.strictObject({
  roomId: z.uuid(), code: roomCodeSchema, mode: z.enum(['private', 'ranked']),
  revision: z.int().nonnegative(), status: statusSchema, role: z.enum(['first', 'second', 'spectator']),
  players: z.strictObject({ first: playerSchema, second: playerSchema.nullable() }),
  spectators: z.int().nonnegative(),
  series: z.strictObject({
    bestOf: z.literal([3, 5]), round: z.int().positive(),
    first: z.int().min(0).max(3), second: z.int().min(0).max(3),
    winner: seatSchema.nullable(), endedBy: z.enum(['score', 'forfeit', 'abandoned']).nullable(),
  }).optional(),
  rematch: z.strictObject({ seat: seatSchema, id: z.uuid() }).optional(),
  record: gameRecordSchema, seq: z.int().nonnegative(),
  serverAt: millis, finishedAt: millis.optional(), reconnectUntil: millis.nullable(),
  remaining: z.strictObject({ first: millis.nullable(), second: millis.nullable() }),
  guess: cell.nullable().optional(), guessResult: guessResult.nullable().optional(),
  result: resultSchema.nullable(), chat: z.array(chatMessageSchema).max(40),
})
export const onlineSyncSchema = z.strictObject({ profile: guestSchema, queued: z.boolean(), room: roomSnapshotSchema.nullable() })
export const onlineAckSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true) }),
  z.strictObject({ ok: z.literal(false), error: z.string().max(80) }),
])
export const friendCommandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('request'), username: z.string().trim().min(1).max(playerNameMaxLength) }),
  z.strictObject({ type: z.literal('accept'), id: z.uuid() }),
  z.strictObject({ type: z.literal('remove'), id: z.uuid(), state: z.enum(['friend','sent','received']) }),
])
export type FriendCommand = z.infer<typeof friendCommandSchema>
const turnVerdict = z.enum(['win', 'blocked', 'threat'])
export const turnDuelCommandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('invite'), friendshipId: z.uuid(), matchId: z.uuid(), prefixLength: z.int().min(1).max(512) }),
  z.strictObject({ type: z.enum(['accept', 'cancel', 'dismiss']), id: z.uuid() }),
  z.strictObject({ type: z.literal('pick'), id: z.uuid(), move: cell }),
])
export type TurnDuelCommand = z.infer<typeof turnDuelCommandSchema>
const turnDuelBase = z.strictObject({
  id: z.uuid(), side: z.enum(['sent', 'received']), peer: z.string().min(1).max(playerNameMaxLength), deadline: millis,
})
const unrevealed = { other: z.null(), mineVerdict: z.null(), otherVerdict: z.null() }
export const turnDuelStateSchema = z.strictObject({
  serverAt: millis,
  duel: z.discriminatedUnion('phase', [
    turnDuelBase.extend({ phase: z.literal('pending'), prefix: z.null(), locked: z.literal(false), mine: z.null(), ...unrevealed }),
    turnDuelBase.extend({ phase: z.literal('playing'), prefix: gameRecordSchema, locked: z.boolean(), mine: cell.nullable(), ...unrevealed }),
    turnDuelBase.extend({
      phase: z.literal('revealed'), prefix: gameRecordSchema, locked: z.boolean(), mine: cell.nullable(),
      other: cell.nullable(), mineVerdict: turnVerdict.nullable(), otherVerdict: turnVerdict.nullable(),
    }),
  ]).nullable(),
})
export type TurnDuelState = z.infer<typeof turnDuelStateSchema>

export const duelCommandSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('invite'), id: z.uuid() }),
  z.strictObject({ action: z.enum(['accept', 'cancel']), id: z.uuid(), offer: z.uuid() }),
])
export type DuelCommand = z.infer<typeof duelCommandSchema>
export const friendSchema = z.strictObject({
  id: z.uuid(), username: z.string(), eloRating: z.int(), state: z.enum(['friend','sent','received']),
  presence: z.enum(['available', 'offline', 'busy', 'queued', 'watching', 'waiting', 'playing']).nullable(),
  invite: z.strictObject({ id: z.uuid(), side: z.enum(['sent', 'received']) }).optional(),
})
export const socialSchema = z.strictObject({ entries: z.array(friendSchema) })
export type Friend = z.infer<typeof friendSchema>
export const statsQuerySchema = z.strictObject({
  mode: z.enum(['all', 'private', 'ranked']).default('all'),
  period: z.enum(['all', '7', '30']).default('all'),
})
const splitStats = z.strictObject({ wins: millis, total: z.int().positive() })
export const playerStatsSchema = z.strictObject({
  wins: z.int().nonnegative(), losses: z.int().nonnegative(), draws: z.int().nonnegative(),
  delta: z.int(), best: z.int().nonnegative(), streak: z.int().nonnegative(), recent: z.string().regex(/^[WDL]{0,10}$/),
  seconds: millis, peak: z.int(),
  trend: z.array(z.strictObject({ at: z.iso.datetime(), rating: z.int(), delta: z.int() })).max(50),
  rules: z.array(splitStats.extend({ rule: z.enum(['caro-vietnamese', 'standard', 'freestyle', 'swap2']) })),
  sides: z.array(splitStats.extend({ stone: stoneSchema })),
  rivals: z.array(splitStats.extend({ username: z.string(), draws: millis })).max(20),
})
export type PlayerStats = z.infer<typeof playerStatsSchema>
export type StatsQuery = z.infer<typeof statsQuerySchema>
export const historyQuerySchema = z.strictObject({ before: z.uuid().optional() })
export const matchIdSchema = z.strictObject({ id: z.uuid() })
const historyItemSchema = matchIdSchema.extend({
  seat: seatSchema.optional(),
  opponent: z.string().min(1), mode: z.enum(['private', 'ranked']), endedAt: z.iso.datetime(),
  outcome: z.enum(['win', 'loss', 'draw', 'abandoned']), delta: z.int(),
})
export const historyPageSchema = z.strictObject({ items: z.array(historyItemSchema).max(10), next: z.uuid().nullable() })
export type HistoryItem = z.infer<typeof historyItemSchema>
export type HistoryPage = z.infer<typeof historyPageSchema>
export const networkStatsSchema = z.strictObject({
  players: z.int().nonnegative(), matches: z.int().nonnegative(), queued: z.int().nonnegative(),
})
export const adminAccessSchema = z.strictObject({ allowed: z.boolean() })
export const adminQuerySchema = z.strictObject({
  q: z.string().trim().max(playerNameMaxLength).default(''),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
})
export const adminTargetSchema = z.strictObject({ id: z.uuid() })
export const adminResultSchema = z.strictObject({ revoked: z.int().nonnegative() })
export const adminReportSchema = z.strictObject({
  users: z.int().nonnegative(), games: z.int().nonnegative(), live: networkStatsSchema, hasNext: z.boolean(),
  rows: z.array(z.strictObject({
    id: z.uuid(), username: z.string(), eloRating: z.int(), sessions: z.int().nonnegative(), admin: z.boolean(),
  })),
})
export type AdminReport = z.infer<typeof adminReportSchema>
export type NetworkStats = z.infer<typeof networkStatsSchema>
export const leaderboardSchema = z.array(guestSchema).max(20)

export type Guest = z.infer<typeof guestSchema>
export type OnlineConfig = z.infer<typeof onlineConfigSchema>
export type OnlineCommand = z.infer<typeof onlineCommandSchema>
export type MoveIntent = z.infer<typeof gameIntent>
export type RoomResult = z.infer<typeof resultSchema>
export type RoomSnapshot = Omit<z.infer<typeof roomSnapshotSchema>, 'record'> & { readonly record: GameRecord }
export type OnlineSync = Omit<z.infer<typeof onlineSyncSchema>, 'room'> & { readonly room: RoomSnapshot | null }
export type OnlineAck = z.infer<typeof onlineAckSchema>
export type RoomRole = RoomSnapshot['role']
export type ChatInput = z.infer<typeof chatPayload>
export type ChatMessage = z.infer<typeof chatMessageSchema>
export interface ToClientEvents {
  'caro:social': () => void
  'caro:turn-duel': () => void
  'caro:sync': (data: OnlineSync) => void
}
export interface ToServerEvents {
  'caro:command': (input: unknown, ack: (response: OnlineAck) => void) => void
  'caro:ping': (ack: (response: NetworkStats) => void) => void
  'caro:resync': (ack: () => void) => void
}
