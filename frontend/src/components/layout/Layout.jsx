import { Suspense, useCallback, useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'

import TopNav from './TopNav'
import CommandPalette from './CommandPalette'
import { PageSkeleton } from '../common/Skeleton'
import { applyTheme, getInitialTheme } from '../../utils/theme'

function Layout() {
  const [isPaletteOpen, setIsPaletteOpen] = useState(false)
  const [theme, setTheme] = useState(() => getInitialTheme())

  const toggleTheme = useCallback(() => {
    setTheme((current) => {
      const next = current === 'dark' ? 'light' : 'dark'
      applyTheme(next)
      return next
    })
  }, [])

  // Ctrl+K / Cmd+K opens the command palette anywhere in the app shell.
  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setIsPaletteOpen((open) => !open)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <TopNav
        onOpenCommandPalette={() => setIsPaletteOpen(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 animate-[page-enter_240ms_cubic-bezier(0.2,0.8,0.2,1)]">
        {/* Each page's code is downloaded the first time it is
            opened (see App.jsx); this shows while it arrives. */}
        <Suspense fallback={<PageSkeleton />}>
          <Outlet />
        </Suspense>
      </main>

      <CommandPalette
        isOpen={isPaletteOpen}
        onClose={() => setIsPaletteOpen(false)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    </div>
  )
}

export default Layout
