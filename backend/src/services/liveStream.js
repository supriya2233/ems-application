/*
 * Live updates with Server-Sent Events (SSE).
 *
 * The browser opens one long-lived GET request (EventSource) and
 * the server keeps writing small text messages into it:
 *
 *   event: activity
 *   data: {"type":"leave.approved", ...}
 *
 * It is one-way (server → browser), built into every browser and
 * needs no extra library. Actions still go through the normal API.
 */

import { visibleEvent } from './permissions.js'

// Open streams: response → the signed-in user it belongs to.
const clients = new Map()

/* Format one SSE message (pure, tested). */
export function formatSSE(eventName, data) {
  return `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`
}

/*
 * Each tab gets only what its user may see (services/permissions.js:
 * a manager gets no payroll events, an employee only their own).
 */
export function broadcast(eventName, data) {
  const messages = new Map() // role + employee → formatted text, built once

  for (const [res, user] of clients) {
    const key = `${user.role}|${user.employeeId || ''}`
    if (!messages.has(key)) {
      const visible = visibleEvent(user, eventName, data)
      messages.set(key, visible ? formatSSE(eventName, visible) : null)
    }
    const message = messages.get(key)
    if (message) res.write(message)
  }
}

export function clientCount() {
  return clients.size
}

/* On shutdown: tell every open tab the stream is ending and close it. */
export function closeAllClients() {
  for (const res of clients.keys()) {
    try {
      res.end()
    } catch {
      // already gone
    }
  }
  clients.clear()
}

/* A user signed out everywhere / was switched off: close their tabs' streams. */
export function closeStreamsFor(userId) {
  for (const [res, user] of clients) {
    if (String(user._id) === String(userId)) {
      clients.delete(res)
      try {
        res.end()
      } catch {
        // already gone
      }
    }
  }
}

/* GET /api/stream (signed-in users only, see server.js) */
export function streamHandler(req, res) {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  })
  res.flushHeaders()

  // Ask the browser to wait 3 s before reconnecting if we drop.
  res.write('retry: 3000\n\n')
  res.write(formatSSE('ready', { at: new Date().toISOString() }))

  clients.set(res, req.user)

  // A comment line every 25 s keeps proxies from closing an
  // idle connection.
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000)

  // A tab that is gone mid-write must not crash the server.
  res.on('error', () => {
    clearInterval(heartbeat)
    clients.delete(res)
  })

  req.on('close', () => {
    clearInterval(heartbeat)
    clients.delete(res)
  })
}
