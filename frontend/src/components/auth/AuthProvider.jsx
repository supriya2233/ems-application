import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { SIGNED_OUT_EVENT } from '../../services/apiClient'
import * as auth from '../../services/authService'
import { setMoneyFormat } from '../../utils/money'
import { AuthContext } from './authContext'

const CHANNEL_NAME = 'ems-auth'

/*
 * Who is signed in, for the whole app.
 *
 *   status   'loading' → 'signed-in' | 'signed-out'
 *   session  { user, permissions, employee } from GET /api/auth/me
 *
 * The session itself is an httpOnly cookie the browser keeps; this
 * only asks the server who it belongs to. Signing in or out in one
 * tab tells the other tabs (BroadcastChannel), so they follow.
 */
function AuthProvider({ children }) {
  const [status, setStatus] = useState('loading')
  const [session, setSession] = useState(null)
  const [needsSetup, setNeedsSetup] = useState(false)
  const [notice, setNotice] = useState('') // e.g. "Your session ended"
  const statusRef = useRef(status)
  useEffect(() => {
    statusRef.current = status
  }, [status])

  const showSignedOut = useCallback(async (message = '') => {
    setSession(null)
    setNotice(message)
    try {
      setNeedsSetup((await auth.getAuthStatus()).needsSetup)
    } catch {
      setNeedsSetup(false)
    }
    setStatus('signed-out')
  }, [])

  const load = useCallback(async () => {
    try {
      const data = await auth.getSession()
      setMoneyFormat(data.company) // before any page draws an amount
      setSession(data)
      setNotice('')
      setStatus('signed-in')
    } catch (error) {
      await showSignedOut(error.status === 401 ? '' : error.message)
    }
  }, [showSignedOut])

  useEffect(() => {
    load()
  }, [load])

  // Other tabs: follow sign-in and sign-out.
  useEffect(() => {
    if (typeof BroadcastChannel !== 'function') return undefined
    const channel = new BroadcastChannel(CHANNEL_NAME)
    channel.onmessage = (message) => {
      if (message.data === 'signed-in') load()
      if (message.data === 'signed-out') showSignedOut('')
    }
    return () => channel.close()
  }, [load, showSignedOut])

  const tellOtherTabs = (message) => {
    if (typeof BroadcastChannel !== 'function') return
    const channel = new BroadcastChannel(CHANNEL_NAME)
    channel.postMessage(message)
    channel.close()
  }

  // Any API call answered 401: the session ended (expired, password
  // changed elsewhere, account switched off).
  useEffect(() => {
    const onSignedOut = () => {
      if (statusRef.current === 'signed-in') showSignedOut('Your session has ended. Please sign in again.')
    }
    window.addEventListener(SIGNED_OUT_EVENT, onSignedOut)
    return () => window.removeEventListener(SIGNED_OUT_EVENT, onSignedOut)
  }, [showSignedOut])

  const signIn = useCallback(async (email, password) => {
    const data = await auth.signIn(email, password)
    setMoneyFormat(data.company)
    setSession(data)
    setNotice('')
    setStatus('signed-in')
    tellOtherTabs('signed-in')
    return data
  }, [])

  const setupFirstAdmin = useCallback(async (details) => {
    const data = await auth.setupFirstAdmin(details)
    setMoneyFormat(data.company)
    setSession(data)
    setNeedsSetup(false)
    setStatus('signed-in')
    tellOtherTabs('signed-in')
    return data
  }, [])

  const signOut = useCallback(async () => {
    try {
      await auth.signOut()
    } finally {
      tellOtherTabs('signed-out')
      await showSignedOut('You have signed out.')
    }
  }, [showSignedOut])

  const setEmailNotifications = useCallback(async (on) => {
    const { data, message } = await auth.setEmailNotifications(on)
    setSession(data)
    return message
  }, [])

  const value = useMemo(() => {
    const permissions = new Set(session?.permissions || [])
    return {
      status,
      session,
      user: session?.user || null,
      employee: session?.employee || null,
      needsSetup,
      notice,
      can: (permission) => permissions.has(permission),
      signIn,
      signOut,
      setupFirstAdmin,
      setEmailNotifications,
      emailAvailable: Boolean(session?.features?.email),
      reload: load,
    }
  }, [status, session, needsSetup, notice, signIn, signOut, setupFirstAdmin, setEmailNotifications, load])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export default AuthProvider
