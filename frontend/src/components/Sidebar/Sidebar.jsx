import { useEffect, useState } from 'react'
import SidebarBrand from './SidebarBrand/SidebarBrand'
import SidebarFooter from './SidebarFooter/SidebarFooter'
import SidebarNavigation from './SidebarNavigation/SidebarNavigation'
import './Sidebar.css'

const STORAGE_KEY = 'fpr-sidebar-collapsed'

function Sidebar({ activeItem, visibleItems, onSelect, user, onOpenProfile }) {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === '1'
    } catch {
      return false
    }
  })

  // Mémorise le choix de l'utilisateur
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0')
    } catch {
      /* stockage indisponible : on ignore */
    }
  }, [collapsed])

  // Raccourci clavier : Ctrl + B (ou Cmd + B)
  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
        event.preventDefault()
        setCollapsed((value) => !value)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <aside
      className={`sidebar${collapsed ? ' collapsed' : ''}`}
      aria-label="Barre latérale"
    >
      {/* Décors visuels (isolés pour ne pas couper le bouton de réduction) */}
      <div className="sidebar-bg" aria-hidden="true">
        <span className="sidebar-glow" />
        <span className="sidebar-grid" />
        <span className="sidebar-orbit" />
      </div>

      <button
        type="button"
        className="sidebar-toggle"
        onClick={() => setCollapsed((value) => !value)}
        aria-label={collapsed ? 'Agrandir la barre latérale' : 'Réduire la barre latérale'}
        aria-expanded={!collapsed}
        title={collapsed ? 'Agrandir (Ctrl + B)' : 'Réduire (Ctrl + B)'}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m15 18-6-6 6-6" />
        </svg>
      </button>

      <SidebarBrand />
      <div className="sidebar-rule" role="separator" />

      <div className="sidebar-scroll">
        <SidebarNavigation
          activeItem={activeItem}
          visibleItems={visibleItems}
          onSelect={onSelect}
          collapsed={collapsed}
        />
      </div>

      <SidebarFooter user={user} onOpenProfile={onOpenProfile} />
    </aside>
  )
}

export default Sidebar