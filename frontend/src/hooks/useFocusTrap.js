import { useEffect, useRef } from 'react'

/*
 * Keyboard focus helpers shared by dialogs, the command palette and
 * the mobile navigation drawer.
 */

export const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

export const focusableIn = (container) =>
  container ? [...container.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length > 0) : []

/*
 * Call from a keydown handler. Keeps Tab / Shift+Tab inside
 * `container`, including when focus sits on the container itself
 * (tabIndex -1) or on something that is not tabbable.
 */
export function trapTab(event, container) {
  if (event.key !== 'Tab' || !container) return

  const focusable = focusableIn(container)
  if (focusable.length === 0) {
    event.preventDefault()
    container.focus()
    return
  }

  const first = focusable[0]
  const last = focusable.at(-1)
  const index = focusable.indexOf(document.activeElement)

  if (event.shiftKey && index <= 0) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (index === -1 || index === focusable.length - 1)) {
    event.preventDefault()
    first.focus()
  }
}

// Several overlays can be open at once (a confirm over a form), so
// count them and unlock page scrolling after the last one closes.
let scrollLocks = 0

export function lockScroll() {
  scrollLocks += 1
  document.body.style.overflow = 'hidden'
  return () => {
    scrollLocks = Math.max(0, scrollLocks - 1)
    if (scrollLocks === 0) document.body.style.overflow = ''
  }
}

/*
 * While `active`: Tab stays inside the element the returned ref is
 * put on, Escape calls onEscape, the page behind does not scroll
 * (lockBodyScroll), and on close focus returns to whatever had it
 * before (usually the button that opened it).
 *
 *   const ref = useFocusTrap(isOpen, { onEscape: close })
 *   <div ref={ref}>…</div>
 */
export function useFocusTrap(active, { onEscape, lockBodyScroll = false, initialFocus } = {}) {
  const ref = useRef(null)
  const onEscapeRef = useRef(onEscape)

  useEffect(() => {
    onEscapeRef.current = onEscape
  }, [onEscape])

  useEffect(() => {
    if (!active) return undefined

    const container = ref.current
    const previouslyFocused = document.activeElement
    const unlock = lockBodyScroll ? lockScroll() : null

    const target =
      (initialFocus && container?.querySelector(initialFocus)) || focusableIn(container)[0] || container
    target?.focus?.()

    const onKeyDown = (event) => {
      if (event.key === 'Escape' && onEscapeRef.current) {
        event.stopPropagation()
        onEscapeRef.current()
        return
      }
      trapTab(event, container)
    }

    container?.addEventListener('keydown', onKeyDown)

    return () => {
      container?.removeEventListener('keydown', onKeyDown)
      unlock?.()
      if (previouslyFocused?.focus && document.contains(previouslyFocused)) {
        previouslyFocused.focus()
      }
    }
  }, [active, lockBodyScroll, initialFocus])

  return ref
}
