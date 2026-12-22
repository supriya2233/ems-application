import User from '../models/User.js'
import { onEvent } from './events.js'
import { emailEnabled, mailConfig, sendMail } from './mailer.js'
import { visibleEvent } from './permissions.js'

/*
 * Notifications by email (off unless SMTP_HOST is set, see mailer.js).
 *
 *  - The HR inbox: every notification goes to active admins and managers
 *    who may see it (managers never get payroll ones), as in the bell.
 *  - Personal: the employee an event is about gets the few that matter
 *    to them (their leave decided, a task assigned, a payslip ready).
 *  - Nobody is emailed about their own action, and anyone can switch
 *    emails off in their account menu.
 * Sent one by one in the background; a failure is logged and retried once.
 */

const PERSONAL = {
  'leave.approved': () => 'Your leave was approved',
  'leave.rejected': () => 'Your leave request was not approved',
  'leave.cancelled': () => 'Your leave was cancelled',
  'payroll.processed': () => 'Your payslip is ready',
  'tasks.created': () => 'A task was assigned to you',
}

/*
 * Who gets an email for one event: [{ user, subject, message, link }].
 * users: active logins with { _id, name, email, role, employeeId, emailNotifications }
 */
export function emailRecipients(event, users) {
  const wantsEmail = (user) => user.active !== false && user.emailNotifications !== false && Boolean(user.email)
  const notMe = (user) => !event.actorId || String(user._id) !== String(event.actorId)
  const result = new Map()

  const personal = PERSONAL[event.type]
  if (personal && event.employeeId && event.notify) {
    const person = users.find((user) => user.employeeId === event.employeeId)
    if (person && wantsEmail(person) && notMe(person)) {
      result.set(String(person._id), { user: person, subject: personal(event), message: event.notify.message, link: '/me' })
    }
  }

  if (event.notify) {
    for (const user of users) {
      if (user.role === 'employee' || result.has(String(user._id))) continue
      if (!wantsEmail(user) || !notMe(user)) continue
      if (!visibleEvent(user, 'notification', { type: event.type })) continue
      result.set(String(user._id), { user, subject: event.notify.title, message: event.notify.message, link: event.link || '/notifications' })
    }
  }

  return [...result.values()]
}

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])

/* The email itself: short, with one link back into the app. */
export function composeEmail({ user, subject, message, link }, { appUrl }) {
  const url = `${appUrl}${link.startsWith('/') ? link : `/${link}`}`
  const footer = 'You get this because email notifications are on for your EMS login. Switch them off in the account menu (top right).'
  return {
    to: user.email,
    subject: `EMS · ${subject}`,
    text: `Hi ${user.name},\n\n${message}\n\nOpen in EMS: ${url}\n\n--\n${footer}\n`,
    html: `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1f2937">
<p>Hi ${escapeHtml(user.name)},</p>
<p>${escapeHtml(message)}</p>
<p><a href="${escapeHtml(url)}" style="display:inline-block;padding:8px 14px;background:#4f46e5;color:#fff;border-radius:6px;text-decoration:none">Open in EMS</a></p>
<p style="color:#6b7280;font-size:13px">${escapeHtml(footer)}</p>
</div>`,
  }
}

// One at a time, so a burst (e.g. generating payroll) doesn't open
// dozens of connections at once.
let queue = Promise.resolve()
const RETRY_MS = 60_000

function enqueue(email, config) {
  queue = queue.then(async () => {
    try {
      await sendMail(email, config)
    } catch (error) {
      console.error(`[email] “${email.subject}” to ${email.to} failed: ${error.message}. Trying again in a minute.`)
      setTimeout(() => {
        sendMail(email, config).catch((again) => console.error(`[email] “${email.subject}” to ${email.to} failed again: ${again.message}`))
      }, RETRY_MS).unref()
    }
  })
  return queue
}

export function registerEmailListener() {
  const config = mailConfig()
  if (!emailEnabled(config)) {
    console.log('[email] Off (set SMTP_HOST in backend/.env to email notifications)')
    return
  }
  console.log(config.mode === 'console' ? '[email] SMTP_HOST=console: emails are printed here, not sent' : `[email] Sending notifications through ${config.host}:${config.port}`)

  onEvent('email', async (event) => {
    if (!event.notify) return
    const users = await User.find({ active: true }, { name: 1, email: 1, role: 1, employeeId: 1, emailNotifications: 1, active: 1 }).lean()
    for (const recipient of emailRecipients(event, users)) {
      enqueue(composeEmail(recipient, config), config)
    }
  })
}
