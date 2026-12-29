/** Work the dialog itself, or do something on a keyboard without a second key. */
const notForUs = new Set([
  ...['tab', 'enter', 'escape', ' ', 'backspace', 'delete', 'capslock', 'dead', 'unidentified'],
  ...['shift', 'control', 'alt', 'altgraph', 'meta', 'contextmenu'],
  ...['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'home', 'end', 'pageup', 'pagedown'],
])
/** With Ctrl: text, tabs and the address belong to the browser. */
const browsers = 'acvxzywtnrlp0+-'

type Pressed = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>

/**
 * What somebody presses for a shortcut, as it is stored. Undefined: this key is not for us.
 * "g" alone waits for a second key.
 */
export function pressedKeys(event: Pressed, before: string): string | undefined {
  const key = event.key.toLowerCase()
  if (notForUs.has(key)) return undefined
  // AltGr on Windows is both, and only writes another character.
  const held = event.ctrlKey || event.metaKey ? (event.altKey ? '' : 'ctrl') : event.altKey && 'alt'
  if (held === 'ctrl' && browsers.includes(key)) return undefined
  if (held) return `${held} ${key}`
  return before === 'g' ? `g ${key}` : key
}
