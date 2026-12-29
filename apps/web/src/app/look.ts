import { useEffect } from 'react'
import { changeTexts } from '../i18n'
import { applyLook, usePreferences } from './preferences'

/** Keeps the page in step with the person's choices, also when they change in this moment. */
export function useLook(): void {
  const preferences = usePreferences()
  const { language, words } = preferences
  useEffect(() => {
    applyLook(preferences)
  }, [preferences])
  useEffect(() => {
    void changeTexts(language, words[language])
  }, [language, words])
}
