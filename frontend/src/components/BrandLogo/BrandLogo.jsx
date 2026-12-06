import { APP_NAME } from '../../branding'
import './BrandLogo.css'

export default function BrandLogo({ compact = false, light = false }) {
  return <span className={`welcome-logo${compact ? ' welcome-logo--compact' : ''}${light ? ' welcome-logo--light' : ''}`} aria-label={APP_NAME}>
    <span className="welcome-logo__icon" aria-hidden="true">
      <svg viewBox="0 0 64 64" fill="none">
        <rect x="2" y="2" width="60" height="60" rx="21" fill="currentColor" />
        <path d="M12 23l9 23 11-18 11 18 9-23" stroke="#fff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M32 10v12m-6-6h12" stroke="#a7f3d0" strokeWidth="3.5" strokeLinecap="round"/>
      </svg>
    </span>
    {!compact && <span className="welcome-logo__word">Welcome<span>+</span></span>}
  </span>
}
