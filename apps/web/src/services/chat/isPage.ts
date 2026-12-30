/**
 * Whether a link that a model wrote leads to a page of ours. It can write anything: also
 * `/\other.host`, which browsers take for `//other.host`, and pages that never were.
 */
export const isPage = (path: string): boolean =>
  /^\/(?:(?:a|apps|add|alerts|activity|settings)(?:[/?#][^\\]*)?)?$/.test(path)
