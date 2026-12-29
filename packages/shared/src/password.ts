export const leastLength = 12

/** Parts that make a long password easy to guess all the same. The server also checks a long list. */
const common = ['password', 'passwort', '12345', 'qwert', 'letmein', 'abc123', 'iloveyou']

export interface Advice {
  /** 0 and 1 cannot be used, 2 is good, 3 is very good. */
  level: 0 | 1 | 2 | 3
  /** What would make it better, or that it is good. */
  text: 'short' | 'common' | 'name' | 'repeats' | 'good' | 'strong'
}

/** Length counts. Rules about signs and digits only make passwords harder to remember. */
export function adviceOn(password: string, name: string): Advice {
  const plain = password.toLowerCase()
  if (password.length < leastLength) return { level: 0, text: 'short' }
  if (common.some((word) => plain.includes(word))) return { level: 1, text: 'common' }
  if (name.trim().length > 2 && plain.includes(name.trim().toLowerCase())) {
    return { level: 1, text: 'name' }
  }
  if (new Set(plain).size < 6) return { level: 1, text: 'repeats' }
  return password.length < 18 ? { level: 2, text: 'good' } : { level: 3, text: 'strong' }
}
