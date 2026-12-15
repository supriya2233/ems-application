import { getNavigationMatch } from '../config/navigation'

const APP_NAME = 'EMS'
export const DEFAULT_TITLE = `${APP_NAME} · People workspace`

/* "/payroll" → "Payroll · Pay & Time · EMS" (tab title for each page). */
export function titleFor(pathname) {
  if (pathname === '/') return DEFAULT_TITLE
  if (pathname.startsWith('/employees/')) return `Employee profile · ${APP_NAME}`
  const match = getNavigationMatch(pathname)
  if (!match) return DEFAULT_TITLE
  const section = match.pillar?.title
  return [match.item.label, section && section !== match.item.label ? section : null, APP_NAME]
    .filter(Boolean)
    .join(' · ')
}

/* Sets (creating if needed) a <meta> or <link> tag in <head>. */
export function setHeadTag(tag, match, attribute, value) {
  const selector = `${tag}[${Object.entries(match).map(([k, v]) => `${k}="${v}"`).join('][')}]`
  let element = document.head.querySelector(selector)
  if (!element) {
    element = document.createElement(tag)
    for (const [key, val] of Object.entries(match)) element.setAttribute(key, val)
    document.head.appendChild(element)
  }
  element.setAttribute(attribute, value)
}
