import { RouterProvider } from '@tanstack/react-router'
import { Toasts, Tooltips } from '../ui'
import { useLook } from './look'
import { router } from './router'

export function App() {
  useLook()
  return (
    <Tooltips>
      <Toasts>
        <RouterProvider router={router} />
      </Toasts>
    </Tooltips>
  )
}
