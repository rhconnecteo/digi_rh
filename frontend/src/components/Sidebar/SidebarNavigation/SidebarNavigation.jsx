import NavigationItem from '../NavigationItem/NavigationItem'
import {
  IconCreationFpr,
  IconIdentification,
  IconOutils,
  IconRecrutement,
  IconTest,
} from './icons'
import './SidebarNavigation.css'

const navigationItems = [
  { label: 'Création FPR', tone: 'peach', icon: <IconCreationFpr /> },
  { label: 'Recrutement', tone: 'sky', icon: <IconRecrutement /> },
  { label: 'Collaborateur', tone: 'rose', icon: <IconIdentification /> },
  { label: 'Création Outils', tone: 'lilac', icon: <IconOutils /> },
  { label: "Test d'outil et retour", tone: 'butter', icon: <IconTest /> },
  { label: 'Suivi PE / PP', tone: 'lilac', icon: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-12 5 2 2 4-4"/></svg> },
  { label: 'Formation', tone: 'sky', icon: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m2 9 10-5 10 5-10 5-10-5Zm4 2v6c4 3 8 3 12 0v-6m4-2v7"/></svg> },
  { label: 'Santé', tone: 'mint', icon: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M20.8 5.8a5 5 0 0 0-7.1 0L12 7.5l-1.7-1.7a5 5 0 0 0-7.1 7.1L12 21l8.8-8.1a5 5 0 0 0 0-7.1Z"/><path d="M3 12h5l2-4 3 8 2-4h6"/></svg> },
  { label: 'Vision 360°', tone: 'mint', icon: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="9" r="2.5"/><path d="M7 17c0-5 10-5 10 0"/></svg> },
  { label: 'Audit', tone: 'mint', icon: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M12 3 3 7v5c0 5 9 9 9 9s9-4 9-9V7z"/><path d="m8 12 3 3 5-6"/></svg> },
]

function SidebarNavigation({ activeItem, visibleItems, onSelect, collapsed = false }) {
  const items = navigationItems.filter((item) => visibleItems.includes(item.label))

  return (
    <nav aria-label="Navigation principale">
      <ul className="navigation-list">
        {items.map((item) => (
          <li key={item.label}>
            <NavigationItem
              item={item}
              isActive={activeItem === item.label}
              onSelect={onSelect}
              collapsed={collapsed}
            />
          </li>
        ))}
      </ul>
    </nav>
  )
}

export default SidebarNavigation