import './SidebarBrand.css'
import { CONNECTEO_LOGO } from '../../../logo_connecteo'

export default function SidebarBrand() {
  return <div className="sidebar-brand">
    <div className="connecteo-brand"><img src={CONNECTEO_LOGO} alt="CONNECTEO" /></div>
    <div className="brand-mark">W+</div>
    <div className="brand-text">Welcome+</div>
  </div>
}
