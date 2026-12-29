import { Navigate, useNavigate } from '@tanstack/react-router'
import { NotFoundPage } from '../../pages/errors/ErrorPages'
import type { ServiceProps } from '../registry'
import { ModelPage } from './ModelPage'
import { ModelsPage } from './ModelsPage'
import { OllamaPanel } from './OllamaPanel'

/** Everything under `/a/<ollama>/`. A model's name can have slashes of its own. */
export function OllamaPages({ app, path }: ServiceProps) {
  const navigate = useNavigate()
  const [place, ...rest] = path.split('/')
  const model = rest.join('/')
  const open = (name?: string) =>
    void navigate({
      to: '/a/$app/$',
      params: { app: app.id, _splat: name ? `models/${name}` : 'models' },
    })
  if (!path) return <Navigate to="/a/$app/$" params={{ app: app.id, _splat: 'models' }} replace />
  if (place !== 'models') return <NotFoundPage />
  return (
    <>
      <OllamaPanel app={app} />
      {model ? (
        <ModelPage key={model} app={app} name={model} onOpen={open} />
      ) : (
        <ModelsPage app={app} />
      )}
    </>
  )
}
