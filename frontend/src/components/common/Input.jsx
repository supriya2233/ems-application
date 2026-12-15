import { useId } from 'react'
import FormField from './FormField'

function Input({
  label,
  hint,
  error,
  required = false,
  icon,
  className = '',
  inputClassName = '',
  id,
  ...rest
}) {
  const generatedId = useId()
  const fieldId = id || generatedId

  return (
    <FormField
      label={label}
      htmlFor={fieldId}
      hint={hint}
      error={error}
      required={required}
      className={className}
    >
      <div className="relative flex items-center">
        {icon && (
          <span className="pointer-events-none absolute left-3 text-ink-secondary">
            {icon}
          </span>
        )}
        <input
          id={fieldId}
          aria-invalid={error ? 'true' : undefined}
          className={`h-[38px] w-full rounded-lg border bg-surface px-3 text-sm text-ink placeholder:text-ink-secondary/60 transition-colors focus:outline-none focus:ring-3 focus:ring-brand/25 disabled:cursor-not-allowed disabled:opacity-60 ${
            error
              ? 'border-rose-500 focus:border-rose-500'
              : 'border-line-input hover:border-[var(--color-border-strong)] focus:border-brand'
          } ${icon ? 'pl-9' : ''} ${inputClassName}`}
          {...rest}
        />
      </div>
    </FormField>
  )
}

export default Input
