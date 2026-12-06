import './SidebarBrand.css'
import { RECRUTEO_LOGO_BASE64 } from '../../../logo_recruteo'

function BrandIcon() {
  return (
    <svg className="brand-icon" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="recruteoBrandBg" x1="4" y1="2" x2="44" y2="46" gradientUnits="userSpaceOnUse">
          <stop stopColor="#5eead4" />
          <stop offset="1" stopColor="#2563eb" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="46" height="46" rx="15" fill="url(#recruteoBrandBg)" />
      <rect x="1.5" y="1.5" width="45" height="45" rx="14.5" stroke="#fff" strokeOpacity="0.35" />
      <path d="M13 11h10c5.4 0 8.5 2.9 8.5 7.3 0 3.2-1.6 5.5-4.5 6.6l5.5 10.1h-7l-4.7-9H19v9h-6V11Zm6 5v5h3.8c1.8 0 2.7-.8 2.7-2.5s-.9-2.5-2.7-2.5H19Z" fill="#fff" />
    </svg>
  )
}

function SidebarBrand() {
  return (
    <div className="sidebar-brand">
      <div className="brand-mark">
        <BrandIcon />
      </div>
      <div className="brand-text">
        <img className="brand-wordmark" src={RECRUTEO_LOGO_BASE64} alt="Recruteo" />
        <p className="brand-caption">Espace de pilotage</p>
      </div>
    </div>
  )
}

export default SidebarBrand