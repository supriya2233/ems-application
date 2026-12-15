import { useId } from 'react'
import FormField from './FormField'

function Select({
  label,
  hint,
  error,
  required = false,
  options = [],
  placeholder,
  className = '',
  selectClassName = '',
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
      <select
        id={fieldId}
        aria-invalid={error ? 'true' : undefined}
        className={`h-[38px] w-full rounded-lg border bg-surface px-3 text-sm text-ink transition-colors focus:outline-none focus:ring-3 focus:ring-brand/25 disabled:cursor-not-allowed disabled:opacity-60 ${
          error
            ? 'border-rose-500 focus:border-rose-500'
            : 'border-line-input hover:border-[var(--color-border-strong)] focus:border-brand'
        } ${selectClassName}`}
        {...rest}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((opt) => {
          const value = typeof opt === 'string' ? opt : opt.value
          const text = typeof opt === 'string' ? opt : opt.label
          return (
            <option key={value} value={value}>
              {text}
            </option>
          )
        })}
      </select>
    </FormField>
  )
}

export default Select
