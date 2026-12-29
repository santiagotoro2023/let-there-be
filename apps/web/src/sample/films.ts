export interface SampleFilm {
  title: string
  year: number
  minutes: number
}

/** Old enough to belong to everybody. */
export const films: readonly SampleFilm[] = [
  { title: 'A Trip to the Moon', year: 1902, minutes: 13 },
  { title: 'Metropolis', year: 1927, minutes: 153 },
  { title: 'Nosferatu', year: 1922, minutes: 94 },
  { title: 'Safety Last!', year: 1923, minutes: 73 },
  { title: 'The General', year: 1926, minutes: 79 },
]
