'use client'

import { Moon, Sun } from 'lucide-react'
import { themeStorageKey } from './theme'

export function ThemeToggle() {
  function handleToggle() {
    const root = document.documentElement
    const theme = root.dataset.theme === 'dark' ? 'light' : 'dark'
    root.dataset.theme = theme
    window.localStorage.setItem(themeStorageKey, theme)
  }

  return (
    <button
      className="theme-toggle"
      type="button"
      onClick={handleToggle}
      aria-label="Alternar tema claro ou escuro"
      title="Alternar tema claro ou escuro"
    >
      <Sun className="theme-icon-light" aria-hidden="true" />
      <Moon className="theme-icon-dark" aria-hidden="true" />
    </button>
  )
}
