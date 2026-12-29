import type { FastifyInstance } from 'fastify'
import { accountAvatarSchema, avatarPrefix, publicRoomsSchema, roomCodeSchema } from '@caro/shared-types/online'
import { accountSession, sessionHash } from './accounts.js'
import type { Database } from './database.js'
import type { Lobby } from './lobby.js'

export function publicRoomRoutes(app: FastifyInstance, lobby: Lobby, db?: Database) {
  app.get('/api/caro/rooms', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    if (!await accountSession(db, sessionHash(request.headers))) return reply.code(401).send({ error: 'session-required' })
    return publicRoomsSchema.parse(lobby.publicRooms())
  })

  // Scope avatar reads to visible rooms. No general lookup by account id.
  app.get<{ Params: { code: string } }>('/api/caro/rooms/:code/avatar', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    if (!db || !await accountSession(db, sessionHash(request.headers))) return reply.code(401).send({ error: 'session-required' })
    const code = roomCodeSchema.safeParse(request.params.code)
    const id = code.success && lobby.publicRoomHost(code.data)
    if (!id) return reply.code(404).send({ error: 'room-missing' })
    const [row] = await db.query<{ avatar: string | null }>('SELECT avatar FROM dbo.users WHERE id=?', id)
    const profile = accountAvatarSchema.safeParse(row)
    if (!profile.success || !profile.data.avatar) return reply.code(204).send()
    return reply.type('image/jpeg').send(Buffer.from(profile.data.avatar.slice(avatarPrefix.length), 'base64'))
  })
}
