import net from 'node:net'
import tls from 'node:tls'
import { randomUUID } from 'node:crypto'
import { hostname } from 'node:os'

/*
 * Sends email over SMTP with Node's own net/tls modules (no extra
 * package). Configured in backend/.env:
 *
 *   SMTP_HOST=smtp.example.com   empty = email off; "console" = print emails to the log
 *   SMTP_PORT=587                587 (STARTTLS, default) or 465 (SMTP_SECURE=true)
 *   SMTP_SECURE=false            true = TLS from the first byte (port 465)
 *   SMTP_USER=… SMTP_PASS=…      optional; never sent without TLS (except to localhost)
 *   MAIL_FROM="EMS <hr@example.com>"
 *   APP_URL=https://ems.example.com   for links in emails
 */

const TIMEOUT_MS = 20_000

export function mailConfig(env = process.env) {
  const host = String(env.SMTP_HOST || '').trim()
  const secure = String(env.SMTP_SECURE || '').toLowerCase() === 'true'
  return {
    host,
    mode: !host ? 'off' : host === 'console' ? 'console' : 'smtp',
    port: Number(env.SMTP_PORT) || (secure ? 465 : 587),
    secure,
    user: String(env.SMTP_USER || ''),
    pass: String(env.SMTP_PASS || ''),
    from: String(env.MAIL_FROM || '').trim(),
    appUrl: String(env.APP_URL || 'http://localhost:5173').replace(/\/+$/, ''),
  }
}

export const emailEnabled = (config = mailConfig()) => config.mode !== 'off'

/* "EMS <hr@x.in>" → "hr@x.in" */
export const addressOf = (value) => (String(value).match(/<([^>]+)>/)?.[1] ?? String(value)).trim()

const isLocal = (host) => ['localhost', '127.0.0.1', '::1'].includes(host)

/* A password only travels encrypted, or to a server on this machine. */
export const mayAuthenticate = (encrypted, host) => encrypted || isLocal(host)

/* RFC 2047: non-ASCII header text as =?UTF-8?B?…?= */
export function encodeHeader(value) {
  const text = String(value).replace(/[\r\n]+/g, ' ')
  // eslint-disable-next-line no-control-regex
  return /^[\x20-\x7e]*$/.test(text) ? text : `=?UTF-8?B?${Buffer.from(text, 'utf8').toString('base64')}?=`
}

const base64Lines = (text) => Buffer.from(text, 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n')

/* The whole message (headers + text and HTML parts), CRLF line endings. */
export function buildMessage({ from, to, subject, text, html, date = new Date(), id = randomUUID() }) {
  const boundary = `ems-${id}`
  const domain = addressOf(from).split('@')[1] || 'localhost'
  const headers = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${date.toUTCString()}`,
    `Message-ID: <${id}@${domain}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ]
  const part = (type, body) =>
    [`--${boundary}`, `Content-Type: ${type}; charset=utf-8`, 'Content-Transfer-Encoding: base64', '', base64Lines(body)].join('\r\n')

  return [...headers, '', part('text/plain', text), part('text/html', html || text), `--${boundary}--`, ''].join('\r\n')
}

/* One SMTP conversation: reads replies, sends commands, upgrades to TLS. */
class SmtpSession {
  constructor(socket) {
    this.attach(socket)
  }

  attach(socket) {
    this.socket = socket
    this.buffer = ''
    this.waiting = null
    socket.setTimeout(TIMEOUT_MS, () => socket.destroy(new Error('The mail server stopped answering')))
    socket.on('data', (chunk) => {
      this.buffer += chunk.toString('utf8')
      this.flush()
    })
    socket.on('error', (error) => this.fail(error))
    socket.on('close', () => this.fail(new Error('The mail server closed the connection')))
  }

  // A reply is complete at a line "250 text" (a space after the code).
  flush() {
    if (!this.waiting) return
    const lines = this.buffer.split('\r\n')
    const end = lines.findIndex((line) => /^\d{3} /.test(line))
    if (end === -1) return
    const reply = lines.slice(0, end + 1)
    this.buffer = lines.slice(end + 1).join('\r\n')
    const { resolve } = this.waiting
    this.waiting = null
    resolve({ code: Number(reply.at(-1).slice(0, 3)), lines: reply.map((line) => line.slice(4)) })
  }

  fail(error) {
    if (!this.waiting) return
    const { reject } = this.waiting
    this.waiting = null
    reject(error)
  }

  read() {
    return new Promise((resolve, reject) => {
      this.waiting = { resolve, reject }
      this.flush()
    })
  }

  async command(line, expect, { secret = false } = {}) {
    if (line !== null) this.socket.write(`${line}\r\n`)
    const reply = await this.read()
    const allowed = Array.isArray(expect) ? expect : [expect]
    if (!allowed.includes(reply.code)) {
      const shown = secret ? '(login details)' : line ?? 'greeting'
      throw new Error(`Mail server refused ${shown}: ${reply.code} ${reply.lines.join(' ')}`)
    }
    return reply
  }
}

function connect(config) {
  return new Promise((resolve, reject) => {
    const options = { host: config.host, port: config.port, servername: config.host }
    const socket = config.secure ? tls.connect(options) : net.connect(options)
    socket.once(config.secure ? 'secureConnect' : 'connect', () => resolve(socket))
    socket.once('error', reject)
  })
}

function upgrade(socket, host) {
  return new Promise((resolve, reject) => {
    const secured = tls.connect({ socket, servername: host }, () => resolve(secured))
    secured.once('error', reject)
  })
}

async function sendSmtp(config, { to, message }) {
  const socket = await connect(config)
  const session = new SmtpSession(socket)
  let encrypted = config.secure

  try {
    await session.command(null, 220)
    const me = hostname() || 'localhost'
    let hello = await session.command(`EHLO ${me}`, 250)

    if (!encrypted && hello.lines.some((line) => /^STARTTLS\b/i.test(line))) {
      await session.command('STARTTLS', 220)
      socket.removeAllListeners('data')
      socket.removeAllListeners('close')
      socket.removeAllListeners('error')
      session.attach(await upgrade(socket, config.host))
      encrypted = true
      hello = await session.command(`EHLO ${me}`, 250)
    }

    if (config.user) {
      if (!mayAuthenticate(encrypted, config.host)) {
        throw new Error('The mail server offers no encryption (STARTTLS), so the password was not sent')
      }
      const plain = Buffer.from(`\0${config.user}\0${config.pass}`, 'utf8').toString('base64')
      await session.command(`AUTH PLAIN ${plain}`, 235, { secret: true })
    }

    await session.command(`MAIL FROM:<${addressOf(config.from)}>`, 250)
    await session.command(`RCPT TO:<${addressOf(to)}>`, [250, 251])
    await session.command('DATA', 354)
    // A line that starts with "." gets a second one (dot-stuffing).
    const body = message.replace(/\r\n\./g, '\r\n..')
    await session.command(`${body}\r\n.`, 250)
    await session.command('QUIT', 221).catch(() => {})
  } finally {
    session.socket.destroy()
  }
}

/*
 * Sends one email. Resolves when the server accepted it; rejects with
 * a readable error otherwise. Does nothing when email is off.
 */
export async function sendMail({ to, subject, text, html }, config = mailConfig()) {
  if (config.mode === 'off') return { sent: false, reason: 'off' }
  if (!config.from) throw new Error('Set MAIL_FROM in backend/.env to send email')
  if (!/^[^\s@<>]+@[^\s@<>]+$/.test(addressOf(to))) throw new Error(`Not an email address: ${to}`)

  const message = buildMessage({ from: config.from, to, subject, text, html })

  if (config.mode === 'console') {
    console.log(`[email] (SMTP_HOST=console, not sent)\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`)
    return { sent: false, reason: 'console' }
  }

  await sendSmtp(config, { to, message })
  return { sent: true }
}
