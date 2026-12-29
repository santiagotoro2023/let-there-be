export const en = {
  home: {
    title: 'Home',
    allWell: 'Everything is running.',
    empty: 'Your apps will show up here. Install one, or connect one you already have.',
  },
} as const

type Texts<T> = { [K in keyof T]: T[K] extends string ? string : Texts<T[K]> }
/** The shape every language must have. A missing or extra key does not compile. */
export type Messages = Texts<typeof en>
