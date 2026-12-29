/** Which question about the sidebar is open. */
export type Asked =
  { what: 'name'; of: 'app' | 'group'; id: string } | { what: 'icon'; of: 'group'; id: string }
