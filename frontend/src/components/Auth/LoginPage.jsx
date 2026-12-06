import { useEffect, useRef, useState } from 'react'
import { readJsonResponse } from '../../api'
import { RECRUTEO_LOGO_BASE64 } from '../../logo_recruteo'
import PasswordInput from './PasswordInput'
import loginImage from './loginImage.js'
import './Login.css'
import './PasswordInput.css'

const MAX_PULL = 38

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

function Lamp({ lit, pull, swing, onToggle, handlers }) {
  return (
    <div className="fpr-lamp">
      <svg viewBox="0 0 160 190" width="160" height="190" role="group" aria-label="Lampe suspendue">
        <defs>
          <linearGradient id="fpr-shade" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#1d3a78" />
            <stop offset="0.55" stopColor="#3b63c9" />
            <stop offset="1" stopColor="#1a2f63" />
          </linearGradient>
          <radialGradient id="fpr-glow">
            <stop offset="0" stopColor="#ffe9a8" stopOpacity="0.95" />
            <stop offset="1" stopColor="#ffd166" stopOpacity="0" />
          </radialGradient>
        </defs>

        <g key={swing} className={`fpr-lamp-body${swing ? ' is-swinging' : ''}`}>
          <line x1="80" y1="0" x2="80" y2="70" className="fpr-lamp-wire" />
          <rect x="73" y="66" width="14" height="16" rx="3" className="fpr-lamp-socket" />
          <circle cx="80" cy="154" r="54" fill="url(#fpr-glow)" className="fpr-lamp-halo" opacity={lit ? 1 : 0} />
          <g className={`fpr-bulb${lit ? ' is-on' : ''}`}>
            <path d="M74 132C62 141 59 156 66 165c6 7 22 7 28 0 7-9 4-24-8-33Z" className="fpr-bulb-glass" />
            <path d="M77 134 75 151M83 134 85 149" className="fpr-bulb-support" />
            <path d="M75 151l2-5 2.6 5 2.6-5 2.6 5 1.4-2" className="fpr-bulb-filament" />
            <path d="M66 148q-1.4 7 2.6 12" className="fpr-bulb-shine" />
          </g>
          <path d="M46 130Q46 90 80 80Q114 90 114 130Z" fill="url(#fpr-shade)" />
          <ellipse cx="80" cy="130" rx="34" ry="4.5" className="fpr-lamp-rim" />
          <path d="M72 124h16v10c0 1.6-1 2.6-2.6 2.6H74.6C73 136.6 72 135.6 72 134Z" className="fpr-bulb-base" />
          <path d="M72 128.5h16M72 132h16" className="fpr-bulb-thread" />
        
        <g
          className="fpr-lamp-pull"
          role="button"
          tabIndex={0}
          aria-pressed={lit}
          aria-label={lit ? 'Tirer le cordon pour éteindre la lumière' : 'Tirer le cordon pour allumer la lumière'}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              onToggle()
            }
          }}
          {...handlers}
        >
          <rect x="98" y="110" width="28" height={90 + pull} fill="transparent" />
          <line x1="112" y1="127" x2="112" y2={150 + pull} className="fpr-lamp-string" />
          <circle cx="112" cy={156 + pull} r="6" className="fpr-lamp-bead" />
        </g>
        </g>
      </svg>
    </div>
  )
}

function Login({ onLogin }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [lit, setLit] = useState(prefersReducedMotion)
  const [pull, setPull] = useState(0)
  const [swing, setSwing] = useState(0)
  const [shake, setShake] = useState(0)
  const dragStart = useRef(null)
  const usernameRef = useRef(null)

  useEffect(() => {
    if (!lit) return undefined
    const timer = setTimeout(() => usernameRef.current?.focus(), 700)
    return () => clearTimeout(timer)
  }, [lit])

  function toggleLight() {
    setLit((value) => !value)
    setSwing((value) => value + 1)
  }

  const handlers = {
    onPointerDown(event) {
      event.currentTarget.setPointerCapture?.(event.pointerId)
      dragStart.current = event.clientY
    },
    onPointerMove(event) {
      if (dragStart.current === null) return
      setPull(Math.max(0, Math.min(MAX_PULL, event.clientY - dragStart.current)))
    },
    onPointerUp() {
      if (dragStart.current === null) return
      dragStart.current = null
      setPull(0)
      toggleLight()
    },
    onPointerCancel() {
      dragStart.current = null
      setPull(0)
    },
  }

  async function submit(event) {
    event.preventDefault()
    setIsSubmitting(true)
    setError('')
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      const result = await readJsonResponse(response)
      if (!response.ok) throw new Error(result.detail || 'La connexion a échoué.')
      onLogin(result)
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Une erreur inattendue s’est produite.')
      setShake((value) => value + 1)
    } finally {
      setIsSubmitting(false)
    }
  }

  const shakeClass = shake === 0 ? '' : shake % 2 ? ' shake-a' : ' shake-b'

  return (
    <main className={`fpr-login-page${lit ? ' is-lit' : ''}`}>
      <section className="fpr-login-showcase" aria-label="Espace de pilotage Recruteo">
        <span className="fpr-login-grid" aria-hidden="true" />
        <span className="fpr-login-aurora fpr-login-aurora-a" aria-hidden="true" />
        <span className="fpr-login-aurora fpr-login-aurora-b" aria-hidden="true" />

        <div className="fpr-login-brand">
          <img className="fpr-login-logo" src={RECRUTEO_LOGO_BASE64} alt="Recruteo" />
          <small>Espace de pilotage</small>
        </div>

        <div className="fpr-login-showcase-copy">
          <span className="fpr-login-pill"><i aria-hidden="true" />Gestion sécurisée des demandes</span>
          <h1>Le recrutement,<br /><em>en toute clarté.</em></h1>
          <p>Centralisez vos demandes FPR, suivez les validations et accompagnez chaque étape du recrutement.</p>
        </div>

        <div className="fpr-login-visual">
          <div className="fpr-login-photo">
            <img
              src={loginImage}
              alt="Un recruteur face à un robot d’intelligence artificielle lors d’un entretien"
            />
          </div>

          <div className="fpr-card fpr-card-steps" aria-hidden="true">
            <h3>Parcours d’une demande</h3>
            <ol>
              <li className="is-done"><span><svg viewBox="0 0 24 24"><path d="m6 12.5 4 4L18 8" /></svg></span>Demande</li>
              <li className="is-done"><span><svg viewBox="0 0 24 24"><path d="m6 12.5 4 4L18 8" /></svg></span>Validation</li>
              <li className="is-active"><span>3</span>Signature</li>
              <li><span>4</span>Recrutement</li>
            </ol>
          </div>
        </div>
      </section>

      <section className="fpr-login-panel">
        <Lamp lit={lit} pull={pull} swing={swing} onToggle={toggleLight} handlers={handlers} />

        <div className="fpr-login-stage">
          <span className="fpr-login-beam" aria-hidden="true" />
          {/* <p className="fpr-login-hint" aria-hidden={lit}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V5m0 0-5 5m5-5 5 5" /></svg>
            <span>Tirez sur le cordon pour vous connecter</span>
          </p> */}

          <form className={`fpr-login-card${shakeClass}`} onSubmit={submit}>
            <div className="fpr-login-mobile-brand" style={{ '--i': 0 }}>
              <img className="fpr-login-logo" src={RECRUTEO_LOGO_BASE64} alt="Recruteo" />
            </div>
            <span className="fpr-login-eyebrow" style={{ '--i': 1 }}>Bienvenue dans votre espace</span>
            <h2 style={{ '--i': 2 }}>Connexion</h2>
            <p className="fpr-login-intro" style={{ '--i': 3 }}>
              Connectez-vous avec votre compte signataire pour accéder à vos demandes.
            </p>
            <div className="fpr-login-field" style={{ '--i': 4 }}>
              <label htmlFor="fpr-login-username">Nom d’utilisateur</label>
              <input
                ref={usernameRef}
                id="fpr-login-username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                required
              />
            </div>
            <div className="fpr-login-field" style={{ '--i': 5 }}>
              <label htmlFor="fpr-login-password">Mot de passe</label>
              <PasswordInput
                id="fpr-login-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </div>
            {error && <p className="fpr-login-error" role="alert">{error}</p>}
            <button className="fpr-login-submit" type="submit" disabled={isSubmitting} style={{ '--i': 6 }}>
              {isSubmitting && <span className="fpr-login-spinner" aria-hidden="true" />}
              {isSubmitting ? 'Connexion…' : 'Se connecter'}
              {!isSubmitting && <span aria-hidden="true">→</span>}
            </button>
            <div className="fpr-login-security" style={{ '--i': 7 }}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3 19 6v5c0 4.5-2.8 7.8-7 10-4.2-2.2-7-5.5-7-10V6l7-3Z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
              <span>Accès réservé · Utilisez votre compte personnel</span>
            </div>
          </form>
        </div>

        <footer className="fpr-login-panel-footer">Recruteo <span>·</span> Espace de pilotage</footer>
      </section>
    </main>
  )
}

export default Login