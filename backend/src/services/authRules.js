/*
 * Login building blocks, using only Node's built-in crypto (no new
 * dependencies). Pure functions apart from the random salt, so they
 * are unit-tested directly (test/auth.test.js).
 *
 *   Passwords  scrypt: a slow, memory-hard hash, so a stolen
 *              database can't be brute-forced quickly. Each password
 *              gets its own random salt.
 *   Sessions   a signed token: "<payload>.<signature>". The payload
 *              says who and until when; the HMAC signature proves the
 *              server issued it. It lives in an httpOnly cookie, so
 *              page scripts can't read it.
 */
import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

export const ROLES = ['admin', 'manager', 'employee']
export const ROLE_LABELS = { admin: 'Admin', manager: 'Manager', employee: 'Employee' }

export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 200

/* ---------------- Passwords ---------------- */

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 }

const scryptAsync = (password, salt, { N, r, p, keylen }) =>
  new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, { N, r, p, maxmem: 64 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key),
    )
  })

/* → "scrypt$16384$8$1$<salt>$<hash>" (parameters stored, so they can change later) */
export async function hashPassword(password) {
  const salt = randomBytes(16)
  const key = await scryptAsync(String(password), salt, SCRYPT)
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$')
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false

  const [, N, r, p, saltText, hashText] = parts
  const expected = Buffer.from(hashText, 'base64')
  const params = { N: Number(N), r: Number(r), p: Number(p), keylen: expected.length }
  if (!expected.length || ![params.N, params.r, params.p].every(Number.isInteger)) return false

  const actual = await scryptAsync(String(password), Buffer.from(saltText, 'base64'), params)
  // Constant-time comparison: how long it takes says nothing about
  // how much of the hash matched.
  return timingSafeEqual(actual, expected)
}

/* '' when fine, otherwise a sentence saying what to fix. */
export function passwordProblem(password, { email = '' } = {}) {
  const text = String(password ?? '')
  if (text.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters for the password`
  if (text.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters for the password`
  if (email && text.toLowerCase() === String(email).toLowerCase()) return 'The password can’t be the same as the email'
  return ''
}

export const normalizeEmail = (value) => String(value ?? '').trim().toLowerCase()
export const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value ?? ''))

/* ---------------- Session tokens ---------------- */

const base64url = (buffer) => Buffer.from(buffer).toString('base64url')
const sign = (text, secret) => createHmac('sha256', secret).update(text).digest('base64url')

/*
 * signToken({ sub: userId, v: tokenVersion }, secret, ttlSeconds)
 * `v` is the user's tokenVersion: raising it (password change,
 * deactivation) makes every older token invalid at once.
 */
export function signToken(claims, secret, ttlSeconds, now = Date.now()) {
  const iat = Math.floor(now / 1000)
  const payload = base64url(JSON.stringify({ ...claims, iat, exp: iat + ttlSeconds }))
  return `${payload}.${sign(payload, secret)}`
}

/* The claims, or null when the token is forged, malformed or expired. */
export function verifyToken(token, secret, now = Date.now()) {
  const [payload, signature, extra] = String(token || '').split('.')
  if (!payload || !signature || extra !== undefined) return null

  const expected = Buffer.from(sign(payload, secret))
  const given = Buffer.from(signature)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null

  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (!claims || typeof claims.exp !== 'number' || claims.exp * 1000 <= now) return null
    return claims
  } catch {
    return null
  }
}

/* ---------------- Cookies (no cookie-parser needed) ---------------- */

/* "a=1; b=two" → { a: '1', b: 'two' } */
export function parseCookies(header = '') {
  const cookies = {}
  for (const raw of String(header).split(';')) {
    const part = raw.trim()
    const index = part.indexOf('=')
    if (index < 1) continue
    const name = part.slice(0, index).trim()
    const value = part.slice(index + 1).trim()
    if (!(name in cookies)) {
      try {
        cookies[name] = decodeURIComponent(value)
      } catch {
        cookies[name] = value
      }
    }
  }
  return cookies
}

/* One Set-Cookie header value. maxAge 0 deletes the cookie. */
export function serializeCookie(name, value, { maxAge, path = '/', httpOnly = true, sameSite = 'Lax', secure = false } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`]
  if (maxAge !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`)
  if (httpOnly) parts.push('HttpOnly')
  if (sameSite) parts.push(`SameSite=${sameSite}`)
  if (secure) parts.push('Secure')
  return parts.join('; ')
}

/* ---------------- Failed-login limiter ---------------- */

/*
 * Slows down password guessing: after `max` failures for the same
 * email from the same address within `windowMs`, further attempts
 * are refused until the window has passed. Kept in memory (one
 * server process, like the live stream).
 */
export function createLoginLimiter({ max = 10, windowMs = 15 * 60 * 1000, maxKeys = 10000 } = {}) {
  const failures = new Map() // key → { count, resetAt }

  const entry = (key, now) => {
    const current = failures.get(key)
    if (current && current.resetAt > now) return current
    failures.delete(key)
    return null
  }

  return {
    /* Seconds to wait, or 0 when an attempt is allowed. */
    retryAfter(key, now = Date.now()) {
      const current = entry(key, now)
      return current && current.count >= max ? Math.ceil((current.resetAt - now) / 1000) : 0
    },
    fail(key, now = Date.now()) {
      if (failures.size >= maxKeys) {
        for (const [name, value] of failures) if (value.resetAt <= now) failures.delete(name)
        if (failures.size >= maxKeys) failures.delete(failures.keys().next().value)
      }
      const current = entry(key, now) || { count: 0, resetAt: now + windowMs }
      current.count += 1
      failures.set(key, current)
    },
    succeed(key) {
      failures.delete(key)
    },
  }
}
