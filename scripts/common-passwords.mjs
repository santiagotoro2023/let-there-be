// Makes apps/server/src/core/common-passwords.bin from SecLists (MIT): passwords that everybody
// tries first. Only those that are long enough to be allowed at all. Kept as the first 6 bytes of
// their SHA-256, sorted, because nobody needs to read other people's passwords in this repository.
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'

const source =
  'https://raw.githubusercontent.com/danielmiessler/SecLists/master/Passwords/Common-Credentials/xato-net-10-million-passwords-1000000.txt'
const answer = await fetch(source)
if (!answer.ok) throw new Error(`${source}: ${answer.status}`)
const words = new Set(
  (await answer.text())
    .split('\n')
    .map((word) => word.trim().toLowerCase())
    .filter((word) => word.length >= 12),
)
const parts = [...words]
  .map((word) => createHash('sha256').update(word).digest().subarray(0, 6))
  .sort(Buffer.compare)
writeFileSync(
  new URL('../apps/server/src/core/common-passwords.bin', import.meta.url),
  Buffer.concat(parts),
)
console.log(`${parts.length} passwords`)
