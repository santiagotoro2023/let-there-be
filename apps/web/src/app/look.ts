import i18next from 'i18next'
import { useEffect } from 'react'
import { changeLanguage } from '../i18n'
import { applyLook, usePreferences } from './preferences'

/** Keeps the page in step with the person's choices, also when they change in this moment. */
export function useLook(): void {
  const preferences = usePreferences()
  const { language } = preferences
  useEffect(() => {
    applyLook(preferences)
  }, [preferences])
  useEffect(() => {
    if (i18next.language !== language) void changeLanguage(language)
  }, [language])
}
