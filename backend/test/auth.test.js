import test from 'node:test'
import assert from 'node:assert/strict'

import {
  createLoginLimiter,
  hashPassword,
  parseCookies,
  passwordProblem,
  serializeCookie,
  signToken,
  verifyPassword,
  verifyToken,
} from '../src/services/authRules.js'

const SECRET = 'x'.repeat(48)

// ---------- passwords ----------

test('a hashed password verifies, a wrong one does not', async () => {
  const stored = await hashPassword('correct horse battery')
  assert.match(stored, /^scrypt\$16384\$8\$1\$/)
  assert.equal(await verifyPassword('correct horse battery', stored), true)
  assert.equal(await verifyPassword('Correct horse battery', stored), false)
})

test('the same password hashes differently each time (random salt)', async () => {
  const [a, b] = await Promise.all([hashPassword('same-password'), hashPassword('same-password')])
  assert.notEqual(a, b)
})

test('a malformed stored hash never verifies', async () => {
  for (const stored of ['', 'plain-text', 'scrypt$1$2$3', 'bcrypt$x$y$z$a$b', null]) {
    assert.equal(await verifyPassword('anything', stored), false)
  }
})

test('password rules: length and not the email', () => {
  assert.match(passwordProblem('short'), /at least 8/)
  assert.match(passwordProblem('x'.repeat(201)), /at most 200/)
  assert.match(passwordProblem('Neha@Acme.in', { email: 'neha@acme.in' }), /same as the email/)
  assert.equal(passwordProblem('a long enough one'), '')
})

// ---------- session tokens ----------

test('a signed token round-trips its claims', () => {
  const now = Date.UTC(2026, 11, 1)
  const token = signToken({ sub: 'u1', v: 3 }, SECRET, 3600, now)
  const claims = verifyToken(token, SECRET, now + 1000)
  assert.equal(claims.sub, 'u1')
  assert.equal(claims.v, 3)
  assert.equal(claims.exp - claims.iat, 3600)
})

test('an expired token is refused', () => {
  const now = Date.UTC(2026, 11, 1)
  const token = signToken({ sub: 'u1', v: 0 }, SECRET, 60, now)
  assert.equal(verifyToken(token, SECRET, now + 61 * 1000), null)
})

test('a token signed with another secret or edited is refused', () => {
  const token = signToken({ sub: 'u1', v: 0 }, SECRET, 3600)
  assert.equal(verifyToken(token, 'y'.repeat(48)), null)

  // Change the payload to another user but keep the old signature.
  const [, signature] = token.split('.')
  const forged = `${Buffer.from(JSON.stringify({ sub: 'admin', v: 0, exp: 9999999999 })).toString('base64url')}.${signature}`
  assert.equal(verifyToken(forged, SECRET), null)

  for (const junk of ['', 'abc', 'a.b.c', '..', null, undefined]) {
    assert.equal(verifyToken(junk, SECRET), null)
  }
})

// ---------- cookies ----------

test('parseCookies reads a Cookie header', () => {
  assert.deepEqual(parseCookies('a=1; ems_session=abc.def; theme=dark%20mode'), {
    a: '1',
    ems_session: 'abc.def',
    theme: 'dark mode',
  })
  assert.deepEqual(parseCookies(''), {})
  assert.deepEqual(parseCookies(undefined), {})
  assert.deepEqual(parseCookies('novalue; =x; ok=1'), { ok: '1' })
})

test('serializeCookie sets the safety attributes', () => {
  const cookie = serializeCookie('ems_session', 'tok', { maxAge: 3600, path: '/api', sameSite: 'Lax', secure: true })
  assert.equal(cookie, 'ems_session=tok; Path=/api; Max-Age=3600; HttpOnly; SameSite=Lax; Secure')
  assert.match(serializeCookie('ems_session', '', { maxAge: 0 }), /Max-Age=0/)
})

// ---------- failed-login limiter ----------

test('the limiter blocks after too many failures, then lets go', () => {
  const limiter = createLoginLimiter({ max: 3, windowMs: 60_000 })
  const t = 1_000_000
  for (let i = 0; i < 3; i++) {
    assert.equal(limiter.retryAfter('ip|a@b.c', t), 0)
    limiter.fail('ip|a@b.c', t)
  }
  assert.equal(limiter.retryAfter('ip|a@b.c', t + 1000), 59)
  assert.equal(limiter.retryAfter('ip|other@b.c', t + 1000), 0) // other accounts unaffected
  assert.equal(limiter.retryAfter('ip|a@b.c', t + 60_001), 0) // window over
})

test('a successful login clears the failures', () => {
  const limiter = createLoginLimiter({ max: 2, windowMs: 60_000 })
  limiter.fail('k', 0)
  limiter.succeed('k')
  limiter.fail('k', 1)
  assert.equal(limiter.retryAfter('k', 2), 0)
})

test('the limiter never grows past maxKeys', () => {
  const limiter = createLoginLimiter({ max: 1, windowMs: 60_000, maxKeys: 3 })
  for (let i = 0; i < 10; i++) limiter.fail(`k${i}`, 0)
  assert.equal(limiter.retryAfter('k9', 1), 60) // the newest is still tracked
  assert.equal(limiter.retryAfter('k0', 1), 0) // the oldest was dropped
})
