import { useState } from 'react'

function PasswordInput({ className = '', onKeyUp, onBlur, ...inputProps }) {
  const [isVisible, setIsVisible] = useState(false)
  const [capsLock, setCapsLock] = useState(false)

  return (
    <>
      <span className={`password-input-wrap ${className}`.trim()}>
        <input
          {...inputProps}
          type={isVisible ? 'text' : 'password'}
          onKeyUp={(event) => {
            setCapsLock(event.getModifierState?.('CapsLock') ?? false)
            onKeyUp?.(event)
          }}
          onBlur={(event) => {
            setCapsLock(false)
            onBlur?.(event)
          }}
        />
        <button
          className="password-visibility-toggle"
          type="button"
          onClick={() => setIsVisible((visible) => !visible)}
          aria-label={isVisible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
          aria-pressed={isVisible}
        >
          {isVisible ? (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8" />
              <path d="M9.9 5.2A10.7 10.7 0 0112 5c5.5 0 9 5 9 7a9.5 9.5 0 01-3 4.5M6.2 6.2C4.1 7.5 3 9.4 3 12c0 2 3.5 7 9 7 1.1 0 2.1-.2 3-.6" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 12s3.2-7 9-7 9 7 9 7-3.2 7-9 7-9-7-9-7z" />
              <circle cx="12" cy="12" r="2.5" />
            </svg>
          )}
        </button>
      </span>
      {capsLock && (
        <small className="password-caps-hint" role="status">
          Verr. Maj. activé
        </small>
      )}
    </>
  )
}

export default PasswordInput