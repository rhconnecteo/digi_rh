import { APP_NAME } from '../../branding'
import './BrandLogo.css'

export default function BrandLogo({ compact = false, light = false }) {
  return (
    <span className={`welcome-logo${compact ? ' welcome-logo--compact' : ''}${light ? ' welcome-logo--light' : ''}`} aria-label={APP_NAME}>
      <span className="welcome-logo__icon" aria-hidden="true">
        <svg viewBox="0 0 48 48" fill="none">
          <rect width="48" height="48" rx="15" fill="url(#welcomeGradient)" />
          <path d="m10 16 5.3 17.5h5l4-11.1 4 11.1h5L38 16h-5.1l-2.7 11-3.8-11h-4.4l-3.8 11-2.7-11H10Z" fill="white" />
          <path d="M36.5 8.5v9m-4.5-4.5h9" stroke="#E4FFF9" strokeWidth="2.8" strokeLinecap="round"/>
          <defs><linearGradient id="welcomeGradient" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse"><stop stopColor="#0EA58E"/><stop offset="1" stopColor="#2367BC"/></linearGradient></defs>
        </svg>
      </span>
      {!compact && <span className="welcome-logo__word">Welcome<span>+</span></span>}
    </span>
  )
}
