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
  { label: 'Création FPR', icon: <IconCreationFpr /> },
  { label: 'Recrutement', icon: <IconRecrutement /> },
  { label: 'Collaborateur', icon: <IconIdentification /> },
  { label: 'Création Outils', icon: <IconOutils /> },
  { label: "Test d'outil et retour", icon: <IconTest /> },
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