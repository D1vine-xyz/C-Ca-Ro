import type { Stone } from '@caro/shared-types'

const mask = 0xffff_ffff_ffff_ffffn

function mix64(value: bigint): bigint {
  let word = (value + 0x9e37_79b9_7f4a_7c15n) & mask
  word = ((word ^ (word >> 30n)) * 0xbf58_476d_1ce4_e5b9n) & mask
  word = ((word ^ (word >> 27n)) * 0x94d0_49bb_1331_11ebn) & mask
  return word ^ (word >> 31n)
}

export function zobristStone(row: number, col: number, stone: Stone): bigint {
  const rowKey = mix64(BigInt(row))
  const colKey = mix64(BigInt(col) ^ 0x9e37_79b9_7f4a_7c15n)
  return mix64(rowKey ^ ((colKey << 1n) | (colKey >> 63n)) ^ BigInt(stone))
}

export function hashText(text: string): bigint {
  let hash = 0xcbf2_9ce4_8422_2325n
  for (const codePoint of text) {
    hash = ((hash ^ BigInt(codePoint.charCodeAt(0))) * 0x0100_0000_01b3n) & mask
  }
  return hash
}
