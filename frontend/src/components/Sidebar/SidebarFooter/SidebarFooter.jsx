import { useEffect, useState } from 'react'
import './SidebarFooter.css'

function formatDate(value) {
  if (!value) return '—'
  return new Date(`${value}T00:00:00`).toLocaleDateString('fr-FR')
}

function SidebarFooter({ user, onOpenProfile }) {
  const [employee, setEmployee] = useState(null)
  const [profileError, setProfileError] = useState('')
  const initials = user.display_name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()

  useEffect(() => {
    const controller = new AbortController()
    async function loadEmployeeProfile() {
      try {
        const response = await fetch('/api/identification-collaborateur/me', {
          signal: controller.signal,
        })
        const result = await response.json()
        if (!response.ok) {
          throw new Error(result.detail || 'Impossible de charger votre fiche collaborateur.')
        }
        setEmployee(result)
        setProfileError('')
      } catch (error) {
        if (error.name !== 'AbortError') {
          setProfileError(
            error instanceof Error ? error.message : 'La fiche collaborateur est indisponible.',
          )
        }
      }
    }

    const refresh = () => { void loadEmployeeProfile() }
    refresh()
    window.addEventListener('fpr:collaborator-profile-updated', refresh)
    return () => {
      window.removeEventListener('fpr:collaborator-profile-updated', refresh)
      controller.abort()
    }
  }, [user.username])

  const employeeName = employee
    ? [employee.prenom, employee.nom].filter(Boolean).join(' ')
    : ''
  const employeeDetails = employee
    ? [
      ['Matricule', employee.matricule_cnto],
      ['Fonction', employee.fonction],
      ['Date d’intégration', formatDate(employee.date_embauche)],
      ['Login', employee.login || user.username],
      ['Mail YAS', employee.mail_yas],
      ['Mail CNTO', employee.mail_cnto],
    ]
    : []

  return (
    <button
      type="button"
      className={`sidebar-footer${employee || user.role === 'collaborateur' ? ' sidebar-footer-collaborator' : ''}`}
      onClick={onOpenProfile}
      aria-label="Ouvrir les paramètres du compte"
      title="Paramètres du compte"
    >
      {user.photo_utilisateur ? (
        <img className="sidebar-profile-photo" src={user.photo_utilisateur} alt="" />
      ) : (
        <span className="sidebar-profile-initials" aria-hidden="true">{initials || '?'}</span>
      )}
      <span className="sidebar-footer-account">
        {employee || user.role === 'collaborateur' ? (
          <>
            <strong>{employeeName || user.display_name}</strong>
            <span className="sidebar-profile-role">
              {user.role === 'admin' ? 'Administrateur' : user.role}
            </span>
            {employee ? (
              <span className="sidebar-employee-details">
                {employeeDetails.map(([label, value]) => (
                  <span key={label}><b>{label} :</b> {value || '—'}</span>
                ))}
              </span>
            ) : (
              <span className="sidebar-employee-message">
                {profileError || 'Fiche collaborateur à compléter'}
              </span>
            )}
          </>
        ) : (
          <>
            <strong>{user.display_name}</strong>
            <span className="sidebar-profile-role">{user.role === 'admin' ? 'Administrateur' : user.role}</span>
          </>
        )}
      </span>
      <span className="sidebar-profile-action" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <circle cx="9" cy="8" r="3" />
          <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
          <path d="m15 6 3.8 3.8m-5.3 5.3 1.3-3.9 6.1-6.1a1.6 1.6 0 0 1 2.3 2.3l-6.1 6.1-3.9 1.3Z" />
        </svg>
      </span>
    </button>
  )
}

export default SidebarFooter