'use client'
import { useSite } from '@/i18n/client'

import { Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTheme } from '@/contexts/theme-context'

export function ThemeToggle() {
  const { tr, uiLocale } = useSite()

  const { theme, setTheme, actualTheme } = useTheme()

  const toggleTheme = () => {
    setTheme(theme === 'light' ? 'dark' : 'light')
  }

  return (
    <Button
      variant="outline"
      size="sm"
      className="sb-theme h-10 w-10 p-0"
      onClick={toggleTheme}
    >
      {actualTheme === 'dark' ? (
        <Sun className="h-4 w-4" />
      ) : (
        <Moon className="h-4 w-4" />
      )}
      <span className="sr-only">{uiLocale === 'cs' ? 'Změnit vzhled' : tr("Toggle theme")}</span>
    </Button>
  )
}
