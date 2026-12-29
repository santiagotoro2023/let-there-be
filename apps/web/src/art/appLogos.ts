/** Files of their own: the page's rules (docs/SECURITY.md section 9) forbid pictures in the code. */
const files = import.meta.glob<string>('../../../../packages/catalogue/logos/*.svg', {
  eager: true,
  query: '?no-inline',
  import: 'default',
})
const logos = new Map(
  Object.entries(files).map(([path, url]) => [path.replace(/^.*\/|\.svg$/g, ''), url]),
)

/** Undefined for an app without a drawing. Its tile then shows the first letter. */
export const logoOf = (app: string): string | undefined => logos.get(app)
