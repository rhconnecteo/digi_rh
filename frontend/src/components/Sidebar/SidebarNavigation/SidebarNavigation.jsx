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
  { label: 'Vision 360°', tone: 'mint', icon: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="9" r="2.5"/><path d="M7 17c0-5 10-5 10 0"/></svg> },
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