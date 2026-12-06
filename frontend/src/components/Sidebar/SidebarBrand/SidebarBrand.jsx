import BrandLogo from '../../BrandLogo/BrandLogo'
import './SidebarBrand.css'

function SidebarBrand() {
  return (
    <div className="sidebar-brand">
      <div className="brand-mark"><BrandLogo compact light /></div>
      <div className="brand-text">
        <BrandLogo light />
        <p className="brand-caption">Votre espace RH</p>
      </div>
    </div>
  )
}
export default SidebarBrand
