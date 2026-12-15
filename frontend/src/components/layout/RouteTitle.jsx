import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

import { setHeadTag, titleFor } from '../../utils/pageTitle'

/*
 * Keeps document.title, the canonical link and the share (Open
 * Graph / Twitter) titles in step with the current page, e.g.
 * "Payroll · Pay & Time · EMS", so tabs, history and bookmarks say
 * where you are. Route changes are silent for screen readers, so the
 * new page name is also announced.
 */
function RouteTitle() {
  const { pathname } = useLocation()
  const firstRender = useRef(true)

  useEffect(() => {
    const title = titleFor(pathname)
    document.title = title

    const url = `${window.location.origin}${pathname}`
    setHeadTag('link', { rel: 'canonical' }, 'href', url)
    setHeadTag('meta', { property: 'og:url' }, 'content', url)
    setHeadTag('meta', { property: 'og:title' }, 'content', title)
    setHeadTag('meta', { name: 'twitter:title' }, 'content', title)

    // Announce navigation (not the first load: the page is read anyway).
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    const live = document.getElementById('route-announcer')
    if (live) live.textContent = title.replace(/ · EMS$/, '')
  }, [pathname])

  return <p id="route-announcer" className="visually-hidden" aria-live="polite" aria-atomic="true" />
}

export default RouteTitle
