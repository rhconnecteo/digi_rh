import './NavigationItem.css'

function NavigationItem({ item, isActive, onSelect, collapsed = false }) {
  return (
    <button
      className={`navigation-item${isActive ? ' active' : ''}`}
      type="button"
      data-tone={item.tone}
      title={item.label}
      onClick={() => onSelect(item.label)}
      aria-current={isActive ? 'page' : undefined}
      aria-label={collapsed ? item.label : undefined}
      data-tooltip={collapsed ? item.label : undefined}
    >
      <span className="navigation-icon" aria-hidden="true">
        {item.icon}
      </span>
      <span className="navigation-label">{item.label}</span>
      <span className="navigation-arrow" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m9 6 6 6-6 6" />
        </svg>
      </span>
    </button>
  )
}

export default NavigationItem