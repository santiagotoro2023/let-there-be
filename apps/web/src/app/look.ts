import i18next from 'i18next'
import { useEffect } from 'react'
import { applyLook, usePreferences } from './preferences'

/** Keeps the page in step with the person's choices, also when they change in this moment. */
export function useLook(): void {
  const { accent, density, language } = usePreferences()
  useEffect(() => {
    applyLook({ accent, density })
  }, [accent, density])
  useEffect(() => {
    if (i18next.language !== language) void i18next.changeLanguage(language)
  }, [language])
}
