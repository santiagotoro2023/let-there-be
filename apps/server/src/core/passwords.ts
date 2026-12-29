import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { adviceOn } from '@let-there-be/shared'
import * as argon2 from 'argon2'

// docs/SECURITY.md section 3.
const cost = { type: argon2.argon2id, memoryCost: 64 * 1024, timeCost: 3, parallelism: 1 } as const

const partLength = 6
let list: Buffer | undefined

/** Whether it is one of those everybody tries first (`scripts/common-passwords.mjs`). */
export function isCommon(password: string): boolean {
  list ??= readFileSync(join(import.meta.dirname, 'common-passwords.bin'))
  const wanted = createHash('sha256')
    .update(password.toLowerCase())
    .digest()
    .subarray(0, partLength)
  let low = 0
  let high = list.length / partLength
  while (low < high) {
    const middle = (low + high) >> 1
    const order = list.subarray(middle * partLength, (middle + 1) * partLength).compare(wanted)
    if (order === 0) return true
    if (order < 0) low = middle + 1
    else high = middle
  }
  return false
}

export const isGoodEnough = (password: string, name: string): boolean =>
  adviceOn(password, name).level >= 2 && !isCommon(password)

/** Each check takes 64 MB. More than this at once would let strangers fill the memory. */
const atOnce = 2
let running = 0
const waiting: (() => void)[] = []
async function inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
  if (running >= atOnce) await new Promise<void>((resolve) => waiting.push(resolve))
  else running++
  try {
    return await work()
  } finally {
    // The place goes straight to the next one, or becomes free.
    const next = waiting.shift()
    if (next) next()
    else running--
  }
}

export const hashPassword = (password: string): Promise<string> =>
  inTurn(() => argon2.hash(password, cost))

const nobody = argon2.hash(randomBytes(32), cost)

/** Takes equally long for somebody who does not exist, so that nobody learns which names do. */
export async function isPassword(hash: string | null | undefined, password: string) {
  const known = hash ?? (await nobody)
  const right = await inTurn(() => argon2.verify(known, password))
  return right && Boolean(hash)
}
