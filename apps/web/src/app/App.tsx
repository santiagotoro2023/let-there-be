import { RouterProvider } from '@tanstack/react-router'
import { Toasts, Tooltips } from '../ui'
import { ClockContext } from '../i18n/format'
import { useLook } from './look'
import { usePreferences } from './preferences'
import { router } from './router'

export function App() {
  useLook()
  const { clock } = usePreferences()
  return (
    <ClockContext value={clock}>
      <Tooltips>
        <Toasts>
          <RouterProvider router={router} />
        </Toasts>
      </Tooltips>
    </ClockContext>
  )
}
