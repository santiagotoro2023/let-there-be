import type { en } from './en'
import type { enLater } from './enLater'

type Texts<T> = { [K in keyof T]: T[K] extends string ? string : Texts<T[K]> }

/** The shape every language must have. A missing or extra key does not compile. */
export type First = Texts<typeof en>
export type Later = Texts<typeof enLater>
export type Messages = First & Later
