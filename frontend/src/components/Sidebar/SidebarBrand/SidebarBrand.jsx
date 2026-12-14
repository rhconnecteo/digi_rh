import './SidebarBrand.css'

function SidebarBrand() {
  return (
    <div className="sidebar-brand">
      <div className="brand-mark">W+</div>
      <div className="brand-text">Welcome+</div>
      <div className="connecteo-brand"><img src="/media/connecteo-logo.png" alt="CONNECTEO" onError={e => { e.currentTarget.hidden = true; e.currentTarget.nextElementSibling.hidden = false }} /><span hidden>CONNECTEO</span></div>
    </div>
  )
}
export default SidebarBrand
