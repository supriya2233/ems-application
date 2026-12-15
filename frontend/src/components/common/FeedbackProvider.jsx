import { useCallback, useId, useMemo, useState } from 'react'
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'

import Button from './Button'
import Modal from './Modal'
import { FeedbackContext } from './feedbackContext'

const TOAST_DURATION = 4000

const TOAST_ICONS = {
  success: CircleCheck,
  error: CircleAlert,
  info: Info,
}

let nextToastId = 1

function FeedbackProvider({ children }) {
  /* ---------------- Toasts ---------------- */

  const [toasts, setToasts] = useState([])

  const dismissToast = useCallback((id) => {
    setToasts((current) => current.filter((item) => item.id !== id))
  }, [])

  const showToast = useCallback(
    (type, message) => {
      const id = nextToastId++

      // Keep at most 3 on screen; the oldest goes first.
      setToasts((current) => [...current.slice(-2), { id, type, message }])

      setTimeout(() => dismissToast(id), TOAST_DURATION)
    },
    [dismissToast]
  )

  const toast = useMemo(
    () => ({
      success: (message) => showToast('success', message),
      error: (message) => showToast('error', message),
      info: (message) => showToast('info', message),
    }),
    [showToast]
  )

  /* ---------------- Confirm / prompt dialogs ---------------- */

  // A queue, so two confirm() calls at once each get their own answer
  // (the second waits until the first is closed) instead of the first
  // Promise being left unresolved.
  const [queue, setQueue] = useState([])
  const dialog = queue[0] || null
  const [inputValue, setInputValue] = useState('')
  const inputId = useId()

  const enqueue = useCallback(
    (options, kind) =>
      new Promise((resolve) => {
        setQueue((current) => [
          ...current,
          {
            kind,
            resolve,
            title: 'Are you sure?',
            message: '',
            confirmLabel: 'Confirm',
            cancelLabel: 'Cancel',
            tone: 'primary',
            ...options,
          },
        ])
      }),
    []
  )

  // confirm({...}) → Promise<boolean>
  const confirm = useCallback((options) => enqueue(options, 'confirm'), [enqueue])

  // prompt({..., inputLabel, placeholder, required}) → Promise<string | null>
  // (null when cancelled). Used e.g. for a rejection reason.
  const prompt = useCallback((options) => enqueue(options, 'prompt'), [enqueue])

  const closeDialog = (confirmed) => {
    if (!dialog) return
    if (dialog.kind === 'prompt') {
      dialog.resolve(confirmed ? inputValue.trim() : null)
    } else {
      dialog.resolve(confirmed)
    }
    setInputValue('')
    setQueue((current) => current.slice(1))
  }

  const promptMissing = dialog?.kind === 'prompt' && dialog.required && !inputValue.trim()

  const value = useMemo(() => ({ toast, confirm, prompt }), [toast, confirm, prompt])

  return (
    <FeedbackContext.Provider value={value}>
      {children}

      {dialog && (
        <Modal
          key={queue.length + dialog.title}
          title={dialog.title}
          onClose={() => closeDialog(false)}
          size="sm"
          className="ui-confirm"
          footer={
            <>
              <Button
                variant="secondary"
                onClick={() => closeDialog(false)}
                data-autofocus={dialog.kind === 'prompt' ? undefined : true}
              >
                {dialog.cancelLabel}
              </Button>

              <Button
                variant={dialog.tone === 'danger' ? 'danger' : 'primary'}
                onClick={() => closeDialog(true)}
                disabled={promptMissing}
              >
                {dialog.confirmLabel}
              </Button>
            </>
          }
        >
          {dialog.message && <p className="ui-confirm-message">{dialog.message}</p>}
          {dialog.kind === 'prompt' && (
            <div className="form-group">
              <label htmlFor={inputId}>
                {dialog.inputLabel || 'Reason'}
                {!dialog.required && <span className="form-optional"> (optional)</span>}
              </label>
              <textarea
                id={inputId}
                rows={3}
                value={inputValue}
                placeholder={dialog.placeholder || ''}
                onChange={(event) => setInputValue(event.target.value)}
                required={dialog.required}
                maxLength={500}
                data-autofocus
              />
            </div>
          )}
        </Modal>
      )}

      {/* Always in the page so screen readers announce new toasts */}
      <div className="ui-toast-region" aria-live="polite">
        {toasts.map((item) => {
          const Icon = TOAST_ICONS[item.type]

          return (
            <div
              key={item.id}
              className={`ui-toast ui-toast-${item.type}`}
              role={item.type === 'error' ? 'alert' : 'status'}
            >
              <Icon className="ui-toast-icon" size={18} aria-hidden="true" />

              <p>{item.message}</p>

              <button
                type="button"
                className="ui-toast-close"
                onClick={() => dismissToast(item.id)}
                aria-label="Dismiss notification"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          )
        })}
      </div>
    </FeedbackContext.Provider>
  )
}

export default FeedbackProvider
