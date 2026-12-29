import type { ReactNode } from 'react'
import { brand } from '@let-there-be/shared'
import { accentOf, usePreferences } from '../../app/preferences'
import { Logo } from '../../app/shell/Logo'
import { Artwork } from '../../art/Artwork'
import { pictureUrl } from '../../art/pictures'
import styles from './setup.module.css'

/** One card over the picture, without rail and status bar: sign-in and wizard. */
export function BareWindow({
  title,
  head,
  foot,
  dawn,
  children,
}: {
  title: string
  head?: ReactNode
  foot?: ReactNode
  /** The light comes on, once per installation. */
  dawn?: boolean
  children: ReactNode
}) {
  const { background, accent } = usePreferences()
  return (
    <div className={styles.window}>
      <title>{`${title} - ${brand.name}`}</title>
      {background !== 'none' && (
        <div className={dawn ? styles.dawn : undefined}>
          <Artwork url={pictureUrl(background)} accent={accentOf(accent).fill} bare />
        </div>
      )}
      <main className={styles.card}>
        <div className={styles.head}>
          <p className={styles.brand}>
            <Logo height={24} />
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
