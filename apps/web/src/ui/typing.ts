/**
 * The keys that somebody would press for a text. A machine gets places on a keyboard, not letters:
 * which letter comes out is decided by the layout that is set inside of it.
 */
export interface KeyPress {
  letter: string
  code: string
  shift: boolean
  altGraph: boolean
  /** Waits for the next letter, so a space has to follow. */
  dead: boolean
}
export const layouts = ['us', 'ch', 'de'] as const
export type Layout = (typeof layouts)[number]

const codes = [
  ...['Backquote', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7'],
  ...['Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'],
  ...['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP'],
  ...['BracketLeft', 'BracketRight', 'Backslash'],
  ...['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL'],
  ...['Semicolon', 'Quote'],
  ...['IntlBackslash', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM'],
  ...['Comma', 'Period', 'Slash'],
]

/** One letter for each key above, alone and with Shift. A blank has none. */
const letters: Record<
  Layout,
  { plain: string; shift: string; altGraph: Readonly<Record<string, string>>; dead: string }
> = {
  us: {
    plain: "`1234567890-=qwertyuiop[]\\asdfghjkl;' zxcvbnm,./",
    shift: '~!@#$%^&*()_+QWERTYUIOP{}|ASDFGHJKL:" ZXCVBNM<>?',
    altGraph: {},
    dead: '',
  },
  ch: {
    plain: "§1234567890'^qwertzuiopü¨$asdfghjklöä<yxcvbnm,.-",
    shift: '°+"*ç%&/()=?`QWERTZUIOPè!£ASDFGHJKLéà>YXCVBNM;:_',
    altGraph: {
      ...{ Digit1: '¦', Digit2: '@', Digit3: '#', Digit6: '¬', Digit7: '|', Digit8: '¢' },
      ...{ Minus: '´', Equal: '~', KeyE: '€', BracketLeft: '[', BracketRight: ']' },
      ...{ Quote: '{', Backslash: '}', IntlBackslash: '\\' },
    },
    dead: '^¨`´~',
  },
  de: {
    plain: '^1234567890ß´qwertzuiopü+#asdfghjklöä<yxcvbnm,.-',
    shift: '°!"§$%&/()=?`QWERTZUIOPÜ*\'ASDFGHJKLÖÄ>YXCVBNM;:_',
    altGraph: {
      ...{ Digit2: '²', Digit3: '³', Digit7: '{', Digit8: '[', Digit9: ']', Digit0: '}' },
      ...{ Minus: '\\', KeyQ: '@', KeyE: '€', BracketRight: '~', IntlBackslash: '|', KeyM: 'µ' },
    },
    dead: '^´`',
  },
}

function keysOf(layout: Layout): ReadonlyMap<string, KeyPress> {
  const { dead, ...levels } = letters[layout]
  const found = new Map<string, KeyPress>([
    [' ', { letter: ' ', code: 'Space', shift: false, altGraph: false, dead: false }],
    ['\n', { letter: '\n', code: 'Enter', shift: false, altGraph: false, dead: false }],
    ['\t', { letter: '\t', code: 'Tab', shift: false, altGraph: false, dead: false }],
  ])
  const add = (letter: string, code: string | undefined, level: keyof typeof levels) => {
    if (letter === ' ' || code === undefined || found.has(letter)) return
    found.set(letter, {
      ...{ letter, code, shift: level === 'shift', altGraph: level === 'altGraph' },
      dead: dead.includes(letter),
    })
  }
  for (const level of ['plain', 'shift'] as const) {
    Array.from(levels[level]).forEach((letter, i) => {
      add(letter, codes[i], level)
    })
  }
  for (const [code, letter] of Object.entries(levels.altGraph)) add(letter, code, 'altGraph')
  return found
}

/** `missing`: letters for which this keyboard has no key. Then nothing should be typed at all. */
export function pressesFor(
  text: string,
  layout: Layout,
): { presses: KeyPress[]; missing: string[] } {
  const keys = keysOf(layout)
  const missing = new Set<string>()
  const presses = Array.from(text.replaceAll('\r\n', '\n'), (letter) => {
    const key = keys.get(letter)
    if (!key) missing.add(letter)
    return key
  }).filter((key) => key !== undefined)
  return { presses, missing: [...missing] }
}
