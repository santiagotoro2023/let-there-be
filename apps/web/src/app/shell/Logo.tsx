import { rem } from '../../ui'
/**
 * The hand that gives the light, after the gesture in Michelangelo's "Creation of Adam". Our own
 * drawing. The gaps between the fingers are wide so that they stay open when the logo is small.
 * The browser tab has one with two fingers: public/favicon.svg.
 */
export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={rem(size)} height={rem(size)} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="5" fill="var(--accent)" />
      <g fill="var(--on-accent)">
        <path d="M64 5C57.5 8.8 53 8.6 48 9.2 40.6 10.2 36 14 31.4 18.2 28.6 20.6 25.6 21.8 22 23.2L14.2 26.4C9 28.8 11.6 36.4 17 35L27.4 32C31.4 30.9 35 30.6 39 31.2 47 32.4 55 33.6 64 34.6Z" />
        <circle cx="6.6" cy="42" r="4.8" />
      </g>
      <path
        d="M38.4 29.5C32.4 34 29.8 38 29.8 42.4V46.4M50 31C44.2 37 42.2 41 42.4 45.8V51M61.4 32C56.4 38.6 54.8 42.4 55 46.4V49.4"
        fill="none"
        stroke="var(--on-accent)"
        strokeWidth="7"
        strokeLinecap="round"
      />
    </svg>
  )
}
