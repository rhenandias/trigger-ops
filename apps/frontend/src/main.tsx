import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import {
  applyColorThemeToDom,
  COLOR_THEME_STORAGE_KEY,
  DEFAULT_COLOR_THEME,
  isValidColorTheme,
} from './lib/color-themes'

try {
  const isDark = localStorage.getItem('trigger_ops_theme') === 'dark'
  document.documentElement.classList.toggle('dark', isDark)
  const cachedColorTheme = localStorage.getItem(COLOR_THEME_STORAGE_KEY)
  applyColorThemeToDom(
    isValidColorTheme(cachedColorTheme) ? cachedColorTheme : DEFAULT_COLOR_THEME,
  )
} catch {
  // Ignora falha de acesso ao localStorage
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
