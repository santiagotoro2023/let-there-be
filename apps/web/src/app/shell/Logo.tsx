/** The first light: a gap in the dark that widens towards the floor. */
export function Logo({ height = 28 }: { height?: number }) {
  return (
    <svg width={(height * 20) / 28} height={height} viewBox="0 0 20 28" aria-hidden="true">
      <rect width="20" height="28" rx="2" fill="var(--accent)" />
      <path d="M7 0h1.5L16 28H7z" fill="var(--on-accent)" />
    </svg>
  )
}
