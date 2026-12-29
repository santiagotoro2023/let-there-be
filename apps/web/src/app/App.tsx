import { CSPProvider } from '@base-ui/react/csp-provider'
import { RouterProvider } from '@tanstack/react-router'
import { startToasts, Toasts, Tooltips } from '../ui'
import { ClockContext } from '../i18n/format'
import { Proof } from './account/Proof'
import { soon } from './later'
import { useLook } from './look'
import { usePreferences } from './preferences'
import { router } from './router'

soon(startToasts)

export function App() {
  useLook()
  const { clock } = usePreferences()
  return (
    // The server allows no styles inside the page. styles/base.css has the one rule they need.
    <CSPProvider disableStyleElements>
      <ClockContext value={clock}>
        <Tooltips>
          <RouterProvider router={router} />
          <Proof />
          <Toasts />
        </Tooltips>
      </ClockContext>
    </CSPProvider>
  )
}
