import { useEffect, useId, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Home,
  Moon,
  Plus,
  Search,
  Sun,
} from 'lucide-react'

import { visibleNavigation } from '../../config/navigation'
import { useAuth } from '../auth/authContext'
import { useFocusTrap } from '../../hooks/useFocusTrap'

/*
 * Ctrl+K / ⌘K search for pages and quick actions.
 *
 * Accessibility: a modal dialog with a combobox. Focus moves to the
 * search box, Tab stays inside, Escape closes, focus goes back to
 * whatever opened it, and the page behind does not scroll. Arrow
 * keys move the highlighted option (announced through
 * aria-activedescendant), Enter runs it.
 */
function CommandPalette({ isOpen, onClose, theme, onToggleTheme }) {
  const navigate = useNavigate()
  const { can, employee } = useAuth()
  const hasEmployee = Boolean(employee)
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const listId = useId()
  const optionId = (index) => `${listId}-option-${index}`

  const panelRef = useFocusTrap(isOpen, {
    onEscape: onClose,
    lockBodyScroll: true,
    initialFocus: 'input',
  })

  const items = useMemo(() => {
    const quickActions = [
      {
        id: 'action-landing',
        label: 'View Landing Page',
        group: 'Quick Actions',
        icon: Home,
        run: () => navigate('/'),
      },
      can('employees.write') && {
        id: 'action-add-employee',
        label: 'Add New Employee',
        group: 'Quick Actions',
        icon: Plus,
        run: () => navigate('/employees?action=add'),
      },
      {
        id: 'action-theme',
        label: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        group: 'Quick Actions',
        icon: theme === 'dark' ? Sun : Moon,
        run: () => onToggleTheme(),
      },
    ].filter(Boolean)

    // Only pages this person's role may open.
    const navItems = visibleNavigation(can, { hasEmployee }).groups.flatMap((group) =>
      group.items.map((item) => ({
        id: `nav-${item.path}`,
        label: item.label,
        group: group.title,
        icon: item.icon,
        path: item.path,
        run: () => navigate(item.path),
      }))
    )

    const all = [...quickActions, ...navItems]
    const term = query.trim().toLowerCase()
    if (!term) return all

    return all.filter(
      (entry) =>
        entry.label.toLowerCase().includes(term) ||
        entry.group.toLowerCase().includes(term)
    )
  }, [navigate, onToggleTheme, query, theme, can, hasEmployee])

  useEffect(() => {
    if (!isOpen) {
      setQuery('')
      setSelectedIndex(0)
    }
  }, [isOpen])

  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  // Keep the highlighted option in view while arrowing through.
  useEffect(() => {
    if (!isOpen) return
    document.getElementById(optionId(selectedIndex))?.scrollIntoView({ block: 'nearest' })
    // optionId only depends on listId, which never changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, selectedIndex])

  if (!isOpen) return null

  const executeItem = (item) => {
    if (!item) return
    onClose()
    item.run()
  }

  const handleKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setSelectedIndex((idx) => (items.length ? (idx + 1) % items.length : 0))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setSelectedIndex((idx) =>
        items.length ? (idx - 1 + items.length) % items.length : 0
      )
    } else if (event.key === 'Home') {
      event.preventDefault()
      setSelectedIndex(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setSelectedIndex(Math.max(0, items.length - 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      executeItem(items[selectedIndex])
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[1100] flex items-start justify-center bg-black/50 px-4 pt-[12vh] backdrop-blur-xs"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Search pages and actions"
        tabIndex={-1}
        className="w-full max-w-lg overflow-hidden rounded-xl border border-line bg-surface shadow-2xl outline-none animate-[page-enter_160ms_cubic-bezier(0.2,0.8,0.2,1)]"
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Search size={17} className="shrink-0 text-brand" aria-hidden="true" />
          <input
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={items.length ? optionId(selectedIndex) : undefined}
            aria-label="Search pages and actions"
            autoComplete="off"
            spellCheck="false"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a page or run a quick action…"
            className="palette-input w-full bg-transparent text-sm text-ink placeholder:text-ink-secondary focus:outline-none"
          />
          <kbd className="rounded border border-line bg-surface-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-secondary">
            ESC
          </kbd>
        </div>

        <ul id={listId} role="listbox" aria-label="Results" className="max-h-80 overflow-y-auto p-2">
          {items.length === 0 ? (
            <li role="presentation" className="px-3 py-8 text-center text-sm text-ink-secondary">
              No matching pages or actions.
            </li>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon
              const active = idx === selectedIndex
              return (
                <li
                  key={item.id}
                  id={optionId(idx)}
                  role="option"
                  aria-selected={active}
                  onClick={() => executeItem(item)}
                  onMouseMove={() => setSelectedIndex(idx)}
                  className={`flex min-h-11 w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                    active
                      ? 'bg-brand-soft text-brand'
                      : 'text-ink hover:bg-surface-muted'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon size={16} className="shrink-0 opacity-80" aria-hidden="true" />
                    <span className="font-medium">{item.label}</span>
                  </span>
                  <span className="flex items-center gap-2 text-xs text-ink-secondary">
                    <span>{item.group}</span>
                    {active && <ArrowRight size={13} aria-hidden="true" />}
                  </span>
                </li>
              )
            })
          )}
        </ul>

        <p className="visually-hidden" role="status" aria-live="polite">
          {items.length === 0 ? 'No results' : `${items.length} result${items.length === 1 ? '' : 's'}`}
        </p>
      </div>
    </div>,
    document.body
  )
}

export default CommandPalette
