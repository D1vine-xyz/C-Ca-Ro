import { challengeToken } from './challenge-link'
import { roomCode } from './room-invitation'

export function showsWelcome({ search, hash }: Pick<Location, 'search' | 'hash'>): boolean {
  const parameters = new URLSearchParams(search)
  return !challengeToken(hash) && !roomCode(parameters.get('room'))
    && parameters.get('play') !== '1' && !parameters.has('account') && !parameters.has('lan')
}
