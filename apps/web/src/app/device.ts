const systems = [
  ['iPhone', /iPhone/],
  ['iPad', /iPad/],
  ['Android', /Android/],
  ['Windows', /Windows/],
  ['macOS', /Mac OS X/],
  ['ChromeOS', /CrOS/],
  ['Linux', /Linux/],
] as const
// The order matters: nearly every browser also calls itself Chrome or Safari.
const browsers = [
  ['Edge', /Edg/],
  ['Opera', /OPR\//],
  ['Samsung Internet', /SamsungBrowser/],
  ['Firefox', /Firefox|FxiOS/],
  ['Chrome', /Chrome|CriOS/],
  ['Safari', /Safari/],
] as const

/** "Firefox, Linux": how somebody recognises their own device. Empty if it says nothing. */
export const deviceName = (userAgent: string): string =>
  [browsers, systems]
    .flatMap((list) => list.find(([, sign]) => sign.test(userAgent))?.[0] ?? [])
    .join(', ')
