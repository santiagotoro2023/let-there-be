import { CSPProvider } from '@base-ui/react/csp-provider'
import { RouterProvider } from '@tanstack/react-router'
import { Toasts, Tooltips } from '../ui'
import { ClockContext } from '../i18n/format'
import { Proof } from './account/Proof'
import { useLook } from './look'
import { usePreferences } from './preferences'
import { router } from './router'

export function App() {
  useLook()
  const { clock } = usePreferences()
  return (
    // The server allows no styles inside the page. styles/base.css has the one rule they need.
    <CSPProvider disableStyleElements>
      <ClockContext value={clock}>
        <Tooltips>
          <Toasts>
            <RouterProvider router={router} />
            <Proof />
          </Toasts>
        </Tooltips>
      </ClockContext>
    </CSPProvider>
  )
}
