import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LockKeyhole, Mail, ShieldCheck, User } from 'lucide-react'

import Button from '../components/common/Button'
import Input from '../components/common/Input'
import { useAuth } from '../components/auth/authContext'

const PASSWORD_MIN = 8 // same rule as backend/src/services/authRules.js

/*
 * Sign in, or (on a brand-new install with no logins yet) create the
 * first admin. Shown in place of any workspace page while signed out,
 * so after signing in the person is already where they wanted to go.
 */
function Login() {
  const { needsSetup, notice, signIn, setupFirstAdmin } = useAuth()

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10 text-ink">
      <main className="w-full max-w-[400px]">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2.5 text-ink no-underline">
          <span className="brand-mark h-9 w-9 text-sm" aria-hidden="true">E</span>
          <span className="font-display text-lg font-bold tracking-tight">EMS</span>
        </Link>

        <section className="rounded-[20px] border border-line bg-surface p-6 shadow-[var(--shadow-level-2)] sm:p-8">
          {needsSetup ? <SetupForm onSubmit={setupFirstAdmin} /> : <SignInForm notice={notice} onSubmit={signIn} />}
        </section>

        <p className="mt-5 text-center text-xs text-ink-secondary">
          Your session is kept in a secure cookie for this browser only.
        </p>
      </main>
    </div>
  )
}

function SignInForm({ notice, onSubmit }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onSubmit(email.trim(), password)
    } catch (err) {
      setError(err.message || 'Could not sign in')
      setBusy(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Sign in</h1>
        <p className="mt-1 text-sm text-ink-secondary">Use the login your HR admin gave you.</p>
      </header>

      {notice && !error && <div className="ui-alert" role="status">{notice}</div>}
      {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}

      <Input
        label="Work email"
        type="email"
        autoComplete="username"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        icon={<Mail size={15} aria-hidden="true" />}
        required
        autoFocus
      />
      <Input
        label="Password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        icon={<LockKeyhole size={15} aria-hidden="true" />}
        required
      />

      <Button type="submit" loading={busy} disabled={!email.trim() || !password} fullWidth>
        Sign in
      </Button>

      <p className="text-xs text-ink-secondary">
        Forgot your password? Ask an admin to set a new one under Users.
      </p>
    </form>
  )
}

function SetupForm({ onSubmit }) {
  const [values, setValues] = useState({ name: '', email: '', password: '', confirm: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const set = (field) => (event) => setValues((current) => ({ ...current, [field]: event.target.value }))
  const tooShort = values.password.length > 0 && values.password.length < PASSWORD_MIN
  const mismatch = values.confirm.length > 0 && values.confirm !== values.password

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (values.password.length < PASSWORD_MIN || values.password !== values.confirm) return
    setBusy(true)
    setError('')
    try {
      await onSubmit({ name: values.name.trim(), email: values.email.trim(), password: values.password })
    } catch (err) {
      setError(err.message || 'Could not create the admin')
      setBusy(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <header>
        <span className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-[10px] bg-brand-soft text-brand">
          <ShieldCheck size={18} aria-hidden="true" />
        </span>
        <h1 className="text-xl font-semibold tracking-tight">Set up EMS</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Nobody has a login yet. Create the first admin: you can add everyone else afterwards under Users.
        </p>
      </header>

      {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}

      <Input label="Your name" autoComplete="name" value={values.name} onChange={set('name')} icon={<User size={15} aria-hidden="true" />} required autoFocus />
      <Input label="Work email" type="email" autoComplete="username" value={values.email} onChange={set('email')} icon={<Mail size={15} aria-hidden="true" />} required />
      <Input
        label="Password"
        type="password"
        autoComplete="new-password"
        value={values.password}
        onChange={set('password')}
        hint={`At least ${PASSWORD_MIN} characters.`}
        error={tooShort ? `Use at least ${PASSWORD_MIN} characters.` : ''}
        required
      />
      <Input
        label="Repeat the password"
        type="password"
        autoComplete="new-password"
        value={values.confirm}
        onChange={set('confirm')}
        error={mismatch ? 'The passwords don’t match.' : ''}
        required
      />

      <Button
        type="submit"
        loading={busy}
        disabled={!values.name.trim() || !values.email.trim() || values.password.length < PASSWORD_MIN || values.password !== values.confirm}
        fullWidth
      >
        Create admin and sign in
      </Button>
    </form>
  )
}

export default Login
