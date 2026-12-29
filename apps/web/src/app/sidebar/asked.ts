/** Which question about the sidebar is open. */
export interface Asked {
  what: 'name' | 'icon'
  of: 'app' | 'group'
  id: string
}
