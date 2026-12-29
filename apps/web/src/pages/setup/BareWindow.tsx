import type { ReactNode } from 'react'
import { brand } from '@let-there-be/shared'
import { accentOf, defaults, usePreferences } from '../../app/preferences'
import { Logo } from '../../app/shell/Logo'
import { Artwork } from '../../art/Artwork'
import { isOwnPicture, pictureOf, pictureUrl } from '../../art/pictures'
import styles from './setup.module.css'

/** One card over the picture, without rail and status bar: sign-in and wizard. */
export function BareWindow({
  title,
  head,
  foot,
  children,
}: {
  title: string
  head?: ReactNode
  foot?: ReactNode
  children: ReactNode
}) {
  const { background, accent } = usePreferences()
  // Nobody has signed in yet, and only they may see a picture of their own.
  const picture = pictureOf(isOwnPicture(background) ? defaults.background : background)
  return (
    <div className={styles.window}>
      <title>{`${title} - ${brand.name}`}</title>
      {picture && <Artwork url={pictureUrl(picture)} accent={accentOf(accent).fill} bare />}
      <main className={styles.card}>
        <div className={styles.head}>
          <p className={styles.brand}>
            <Logo size={32} />
            {brand.name}
          </p>
          {head}
        </div>
        {children}
      </main>
      {foot}
    </div>
  )
}
