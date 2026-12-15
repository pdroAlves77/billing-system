import { useLayoutEffect, useState } from 'react'
import { defaultLanguage, messages, type Language } from './i18n'

type Theme = 'light' | 'dark'
const languageKey = 'payments.language'
const themeKey = 'payments.theme'

function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // O navegador pode bloquear o armazenamento. A escolha continua válida nesta aba.
  }
}

export function usePreferences() {
  const [language, setLanguage] = useState<Language>(() =>
    read(languageKey) === 'en' ? 'en' : defaultLanguage,
  )
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = read(themeKey)
    if (saved === 'light' || saved === 'dark') return saved
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })
  const t = messages[language]

  useLayoutEffect(() => {
    document.documentElement.lang = language
    document.documentElement.dataset.theme = theme
    document.title = t.title + ' · ' + t.brand
  }, [language, theme, t])

  function chooseLanguage(next: Language) {
    setLanguage(next)
    save(languageKey, next)
  }

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    save(themeKey, next)
  }

  return { t, language, chooseLanguage, theme, toggleTheme }
}
