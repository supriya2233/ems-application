import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { API_BASE, CLIENT_ID } from '../../services/apiClient'
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../services/notificationService'
import { useToast } from '../common/feedbackContext'
import { LiveEventsContext } from './liveEventsContext'
import { useAuth } from '../auth/authContext'

const LATEST_COUNT = 8
const LOCK_NAME = 'ems-live-stream'
const CHANNEL_NAME = 'ems-live'

/*
 * Live updates (Server-Sent Events) for the whole app, shared by
 * ALL open tabs:
 *
 *   - Browsers allow only ~6 open connections per server. A live
 *     stream keeps one open for as long as the page lives, so six
 *     tabs with their own stream would leave no room for normal
 *     API requests, and pages would hang while loading.
 *   - So only one tab (the "leader") opens the stream. The Web Locks
 *     API picks the leader: whoever holds the lock. The leader
 *     passes each message on to the other tabs with a
 *     BroadcastChannel. When the leader tab closes, its lock is
 *     released and another tab takes over automatically.
 *
 * What it shares with the app:
 *   - notifications + unread count (header bell, Notifications page)
 *   - activity events (dashboard feed, pages that refresh themselves)
 */
function LiveEventsProvider({ children }) {
  const toast = useToast()
  // The HR inbox is for admins and managers; employees get live page
  // refreshes only (the server sends each person what they may see).
  const hasInbox = useAuth().can('notifications.read')

  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [status, setStatus] = useState('connecting') // connecting | live | offline

  const subscribersRef = useRef(new Set())

  const subscribe = useCallback((callback) => {
    subscribersRef.current.add(callback)
    return () => {
      subscribersRef.current.delete(callback)
    }
  }, [])

  const loadLatest = useCallback(async () => {
    if (!hasInbox) return
    try {
      const result = await getNotifications({ limit: LATEST_COUNT })
      setNotifications(result.data)
      setUnreadCount(result.unreadCount)
    } catch {
      // The bell keeps what it has; pages show their own errors.
    }
  }, [hasInbox])

  useEffect(() => {
    loadLatest()

    // Only the leader tab knows the stream's real status.
    let isLeader = false
    let leaderStatus = 'connecting'

    /* ---- What to do with each kind of message (every tab) ---- */
    const handlers = {
      activity: (event) => {
        subscribersRef.current.forEach((callback) => callback(event))
      },

      notification: (notification) => {
        setNotifications((current) =>
          [notification, ...current.filter((item) => item._id !== notification._id)].slice(
            0,
            LATEST_COUNT,
          ),
        )
        setUnreadCount((count) => count + 1)

        // The tab that made the change has already shown "Saved".
        if (notification.clientId !== CLIENT_ID) {
          const show = notification.tone === 'success' ? toast.success : toast.info
          show(`${notification.title}: ${notification.message}`)
        }
      },

      // Someone marked notifications read. The count differs per role
      // (a manager doesn't see payroll ones), so each tab reloads its own.
      'notifications-read': () => loadLatest(),

      status: (value) => {
        if (isLeader) leaderStatus = value
        setStatus(value)
      },

      // A follower tab asks the leader how the stream is doing.
      'status-request': () => {
        if (isLeader) channel?.postMessage({ name: 'status', data: leaderStatus })
      },

      // The stream reconnected: notifications may have been missed.
      resync: () => loadLatest(),
    }

    const handle = (name, data) => handlers[name]?.(data)

    /* ---- Tabs talk to each other on this channel ---- */
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL_NAME) : null

    if (channel) {
      channel.onmessage = (message) => handle(message.data.name, message.data.data)
    }

    // Handle here and pass on to the other tabs.
    const emit = (name, data) => {
      handle(name, data)
      channel?.postMessage({ name, data })
    }

    /* ---- The leader opens the one real connection ---- */
    let closed = false
    let source = null
    let releaseLock = null

    // `handoff`: this tab took over from a leader that closed, so
    // messages sent in between were missed; reload once connected.
    const openStream = ({ handoff = false } = {}) => {
      // withCredentials: send the session cookie (the API may be on another port).
      source = new EventSource(`${API_BASE}/stream`, { withCredentials: true })
      let hasConnected = false
      let needsResync = handoff

      const read = (message) => {
        try {
          return JSON.parse(message.data)
        } catch {
          return null
        }
      }

      source.addEventListener('ready', () => {
        emit('status', 'live')
        if (hasConnected || needsResync) emit('resync')
        hasConnected = true
        needsResync = false
      })

      for (const name of ['activity', 'notification', 'notifications-read']) {
        source.addEventListener(name, (message) => {
          const data = read(message)
          if (data) emit(name, data)
        })
      }

      source.onerror = () => emit('status', 'offline')
    }

    const lockAbort = new AbortController()

    const lead = (handoff) => {
      if (closed) return undefined
      isLeader = true
      openStream({ handoff })
      // Hold the lock until this tab closes or unmounts.
      return new Promise((resolve) => {
        releaseLock = resolve
      })
    }

    if (navigator.locks?.request) {
      // Free lock: lead now. Taken: follow, ask the leader for its
      // real status (it may be offline), and queue up to take over.
      navigator.locks
        .request(LOCK_NAME, { ifAvailable: true }, (lock) => {
          if (lock) return lead(false)
          if (closed) return undefined

          setStatus('connecting')
          channel?.postMessage({ name: 'status-request' })

          navigator.locks
            .request(LOCK_NAME, { signal: lockAbort.signal }, () => lead(true))
            .catch(() => {
              // Aborted while waiting: this tab was closed first.
            })
          return undefined
        })
        .catch(() => {})
    } else {
      isLeader = true
      openStream() // very old browser: one stream per tab
    }

    const stop = () => {
      closed = true
      lockAbort.abort()
      source?.close()
      source = null
      releaseLock?.()
      channel?.close()
    }

    // Leaving the page (closing, reloading, navigating away)
    window.addEventListener('pagehide', stop)

    // Coming back with the browser's Back button can restore the old
    // page from memory, with the stream already closed: reload it.
    const handlePageShow = (event) => {
      if (event.persisted) window.location.reload()
    }
    window.addEventListener('pageshow', handlePageShow)

    return () => {
      window.removeEventListener('pagehide', stop)
      window.removeEventListener('pageshow', handlePageShow)
      stop()
    }
  }, [loadLatest, toast])

  // Optimistic: the bell updates at once. If the server refuses, the
  // previous state comes back and the person is told.
  const markRead = useCallback(
    async (id) => {
      let previous = null
      setNotifications((current) => {
        previous = current
        return current.map((item) => (item._id === id ? { ...item, read: true } : item))
      })
      try {
        const result = await markNotificationRead(id)
        setUnreadCount(result.unreadCount)
        return true
      } catch (error) {
        if (previous) setNotifications(previous)
        toast.error(error.message || 'Couldn’t mark the notification as read')
        return false
      }
    },
    [toast],
  )

  const markAllRead = useCallback(async () => {
    let previous = null
    let previousCount = 0
    setNotifications((current) => {
      previous = current
      return current.map((item) => ({ ...item, read: true }))
    })
    setUnreadCount((count) => {
      previousCount = count
      return 0
    })
    try {
      await markAllNotificationsRead()
      return true
    } catch (error) {
      if (previous) setNotifications(previous)
      setUnreadCount(previousCount)
      toast.error(error.message || 'Couldn’t mark notifications as read')
      return false
    }
  }, [toast])

  const value = useMemo(
    () => ({
      notifications,
      unreadCount,
      status,
      subscribe,
      markRead,
      markAllRead,
      reload: loadLatest,
    }),
    [notifications, unreadCount, status, subscribe, markRead, markAllRead, loadLatest],
  )

  return <LiveEventsContext.Provider value={value}>{children}</LiveEventsContext.Provider>
}

export default LiveEventsProvider
