export const THEMES = { light: 'Hell', dark: 'Dunkel', auto: 'Wie das Handy' }
export type Theme = keyof typeof THEMES

// Read before the first paint, so it is kept in localStorage and not in the database.
const KEY = 'theme'
const systemDark = matchMedia('(prefers-color-scheme: dark)')

export function getTheme(): Theme {
  const saved = localStorage.getItem(KEY)
  return saved !== null && Object.hasOwn(THEMES, saved) ? saved as Theme : 'light'
}

function applyTheme() {
  const theme = getTheme()
  document.documentElement.dataset.theme = theme === 'dark' || (theme === 'auto' && systemDark.matches) ? 'dark' : 'light'
  // The phone colours its own bar at the top with this.
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--ground').trim())
}

export function setTheme(theme: Theme) {
  localStorage.setItem(KEY, theme)
  applyTheme()
}

export function startTheme() {
  applyTheme()
  systemDark.addEventListener('change', applyTheme)
}
