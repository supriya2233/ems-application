import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BellRing, BellOff, ChevronDown, KeyRound, LogOut, UserRound } from 'lucide-react'

import ChangePasswordModal from './ChangePasswordModal'
import { useAuth } from './authContext'
import { useToast } from '../common/feedbackContext'

const initialsOf = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?'

/* The signed-in person in the top bar: My space, password, sign out. */
function UserMenu() {
  const { user, employee, signOut, emailAvailable, setEmailNotifications } = useAuth()
  const toast = useToast()

  const toggleEmail = async () => {
    try {
      toast.success(await setEmailNotifications(!user.emailNotifications))
    } catch (err) {
      toast.error(err.message || 'Could not change the email setting')
    }
  }
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [changingPassword, setChangingPassword] = useState(false)
  const menuRef = useRef(null)
  const buttonRef = useRef(null)

  // Closes on a click outside or Escape (focus back on the button).
  useEffect(() => {
    if (!open) return undefined
    const onClick = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) setOpen(false)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    menuRef.current?.querySelector('[role="menuitem"]')?.focus()
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const moveFocus = (event) => {
    const items = [...event.currentTarget.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"]')]
    const index = items.indexOf(document.activeElement)
    let next = null
    if (event.key === 'ArrowDown') next = items[(index + 1) % items.length]
    else if (event.key === 'ArrowUp') next = items[(index - 1 + items.length) % items.length]
    else if (event.key === 'Tab') setOpen(false)
    if (next) {
      event.preventDefault()
      next.focus()
    }
  }

  if (!user) return null

  const item = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-surface-muted'
  const choose = (action) => () => {
    setOpen(false)
    action()
  }

  return (
    <div className="relative border-l border-line pl-2" ref={menuRef}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="tap-target inline-flex h-8.5 items-center gap-2 rounded-md px-1.5 text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account: ${user.name}, ${user.roleLabel}`}
      >
        <span
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-line bg-brand-soft text-xs font-semibold text-brand"
          aria-hidden="true"
        >
          {initialsOf(user.name)}
        </span>
        <span className="hidden flex-col items-start leading-tight xl:flex" aria-hidden="true">
          <span className="max-w-[140px] truncate text-xs font-semibold text-ink">{user.name}</span>
          <span className="font-mono text-[10px] font-medium tracking-wide text-ink-secondary uppercase">{user.roleLabel}</span>
        </span>
        <ChevronDown size={13} aria-hidden="true" className="hidden xl:block" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account"
          onKeyDown={moveFocus}
          className="absolute right-0 z-50 mt-2 w-60 overflow-hidden rounded-lg border border-line bg-surface p-1 text-ink shadow-xl"
        >
          <div className="border-b border-line px-3 py-2.5">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-ink-secondary">{user.email}</p>
            <p className="mt-1 font-mono text-[10px] font-medium tracking-wide text-ink-secondary uppercase">{user.roleLabel}</p>
          </div>
          {employee && (
            <button type="button" role="menuitem" className={item} onClick={choose(() => navigate('/me'))}>
              <UserRound size={14} className="text-brand" aria-hidden="true" />
              My space
            </button>
          )}
          {emailAvailable && (
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={user.emailNotifications}
              className={item}
              onClick={choose(toggleEmail)}
            >
              {user.emailNotifications
                ? <BellRing size={14} className="text-brand" aria-hidden="true" />
                : <BellOff size={14} className="text-brand" aria-hidden="true" />}
              Email notifications: {user.emailNotifications ? 'on' : 'off'}
            </button>
          )}
          <button type="button" role="menuitem" className={item} onClick={choose(() => setChangingPassword(true))}>
            <KeyRound size={14} className="text-brand" aria-hidden="true" />
            Change password
          </button>
          <button type="button" role="menuitem" className={item} onClick={choose(() => signOut())}>
            <LogOut size={14} className="text-brand" aria-hidden="true" />
            Sign out
          </button>
        </div>
      )}

      {changingPassword && <ChangePasswordModal onClose={() => setChangingPassword(false)} />}
    </div>
  )
}

export default UserMenu
