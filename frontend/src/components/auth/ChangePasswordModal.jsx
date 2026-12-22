import { useState } from 'react'

import Button from '../common/Button'
import Input from '../common/Input'
import Modal from '../common/Modal'
import { useToast } from '../common/feedbackContext'
import { changePassword } from '../../services/authService'

const PASSWORD_MIN = 8

/* Change your own password. Every other session of yours ends. */
function ChangePasswordModal({ onClose }) {
  const toast = useToast()
  const [values, setValues] = useState({ current: '', next: '', confirm: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const set = (field) => (event) => setValues((current) => ({ ...current, [field]: event.target.value }))
  const tooShort = values.next.length > 0 && values.next.length < PASSWORD_MIN
  const mismatch = values.confirm.length > 0 && values.confirm !== values.next
  const ready = values.current && values.next.length >= PASSWORD_MIN && values.next === values.confirm

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!ready) return
    setSaving(true)
    setError('')
    try {
      const result = await changePassword(values.current, values.next)
      toast.success(result.message || 'Password changed')
      onClose()
    } catch (err) {
      setError(err.message || 'Could not change the password')
      setSaving(false)
    }
  }

  return (
    <Modal title="Change password" onClose={() => !saving && onClose()} size="sm">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}
        <Input label="Current password" type="password" autoComplete="current-password" value={values.current} onChange={set('current')} required />
        <Input
          label="New password"
          type="password"
          autoComplete="new-password"
          value={values.next}
          onChange={set('next')}
          hint={`At least ${PASSWORD_MIN} characters. You stay signed in here; other devices are signed out.`}
          error={tooShort ? `Use at least ${PASSWORD_MIN} characters.` : ''}
          required
        />
        <Input
          label="Repeat the new password"
          type="password"
          autoComplete="new-password"
          value={values.confirm}
          onChange={set('confirm')}
          error={mismatch ? 'The passwords don’t match.' : ''}
          required
        />
        <div className="modal-actions">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" loading={saving} disabled={!ready}>Change password</Button>
        </div>
      </form>
    </Modal>
  )
}

export default ChangePasswordModal
