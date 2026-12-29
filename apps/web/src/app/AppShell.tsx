import { Link, Outlet, useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { accentOf, setPreferences, usePreferences } from './preferences'
import { Rail, Shell, StatusChip } from './shell'

export function AppShell() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { background, accent, railNames } = usePreferences()
  return (
    <Shell
      background={background}
      accent={accentOf(accent).fill}
      names={railNames}
      rail={
        <Rail
          names={railNames}
          home={<Link to="/" />}
          main={[
            {
              id: 'home',
              label: t('home.title'),
              icon: 'home',
              render: <Link to="/" activeOptions={{ exact: true }} />,
              open: () => void navigate({ to: '/' }),
            },
          ]}
          foot={[]}
        />
      }
      status={
        <StatusChip
          onClick={() => {
            setPreferences({ railNames: !railNames })
          }}
        >
          {import.meta.env.MODE}
        </StatusChip>
      }
    >
      <Outlet />
    </Shell>
  )
}
