import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ContentContext } from './content-context'
import type { ContentContextValue } from './content-context'
import { bundledContentModel, contentModelSchema, translateMessage, type ContentModel } from './content-schema'
import './content-model.css'

type ContentProviderProps = { appId: string; modelUrl: string; children: ReactNode }

export function ContentProvider({ appId, modelUrl, children }: ContentProviderProps) {
  const [model, setModel] = useState<ContentModel | null>(null)
  const [usingBundle, setUsingBundle] = useState(false)
  const [retry, setRetry] = useState(0)
  const [retrying, setRetrying] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    void fetch(modelUrl, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('CONTENT_MODEL_REQUEST_FAILED')
        const payload: unknown = await response.json()
        const parsed = contentModelSchema.safeParse(payload)
        if (!parsed.success || parsed.data.appId !== appId) throw new Error('CONTENT_MODEL_INVALID')
        return parsed.data
      })
      .then((contentModel) => {
        if (controller.signal.aborted) return
        setModel(contentModel)
        setUsingBundle(false)
      })
      .catch(() => {
        if (controller.signal.aborted) return
        setModel(bundledContentModel)
        setUsingBundle(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setRetrying(false)
      })

    return () => controller.abort()
  }, [appId, modelUrl, retry])

  useEffect(() => {
    if (!model) return
    document.documentElement.lang = model.locale
    document.title = model.messages['meta.title']
    let description = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    if (!description) {
      description = document.createElement('meta')
      description.name = 'description'
      document.head.append(description)
    }
    description.content = model.messages['meta.description']
  }, [model])

  const value = useMemo<ContentContextValue | null>(() => {
    if (!model) return null
    return {
      model,
      t: (key, values = {}) => translateMessage(model, key, values),
    }
  }, [model])

  if (!value) {
    return (
      <main className="content-model-state" role="status" aria-label={bundledContentModel.messages['app.loading']}>
        <span className="content-model-spinner" aria-hidden="true" />
      </main>
    )
  }

  return (
    <ContentContext.Provider value={value}>
      {usingBundle && (
        <div className="content-recovery">
          <p role="status">{value.t(retrying ? 'content.retrying' : 'content.bundled')}</p>
          <button
            type="button"
            className="text-button"
            disabled={retrying}
            onClick={() => {
              setRetrying(true)
              setRetry((attempt) => attempt + 1)
            }}
          >
            {value.t('content.retry')}
          </button>
        </div>
      )}
      {children}
    </ContentContext.Provider>
  )
}
