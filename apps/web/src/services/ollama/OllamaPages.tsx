import { Navigate, useNavigate } from '@tanstack/react-router'
import { NotFoundPage } from '../../pages/errors/ErrorPages'
import type { ServiceProps } from '../registry'
import { ChatPage } from './ChatPage'
import { ModelPage } from './ModelPage'
import { ModelsPage } from './ModelsPage'
import { OllamaPanel } from './OllamaPanel'

/** Everything under `/a/<ollama>/`. It begins with a new chat. A model's name can have slashes. */
export function OllamaPages({ app, path }: ServiceProps) {
  const navigate = useNavigate()
  const [place, ...rest] = path.split('/')
  const name = rest.join('/')
  const go = (to: string) => void navigate({ to: '/a/$app/$', params: { app: app.id, _splat: to } })
  if (place !== '' && place !== 'chat' && place !== 'models') return <NotFoundPage />
  // Somebody who may only look has nothing to ask here.
  if (place === '' && !app.actions.includes('talk')) {
    return <Navigate to="/a/$app/$" params={{ app: app.id, _splat: 'models' }} replace />
  }
  return (
    <>
      <OllamaPanel app={app} />
      {place !== 'models' && (
        <ChatPage
          app={app}
          id={name || undefined}
          onOpen={(id) => {
            if (id) go(`chat/${id}`)
            else void navigate({ to: '/a/$app', params: { app: app.id } })
          }}
        />
      )}
      {place === 'models' && !name && <ModelsPage app={app} />}
      {place === 'models' && name && (
        <ModelPage
          key={name}
          app={app}
          name={name}
          onOpen={(model) => {
            go(model ? `models/${model}` : 'models')
          }}
        />
      )}
    </>
  )
}
