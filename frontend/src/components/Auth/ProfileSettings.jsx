import { useEffect, useState } from 'react'
import { readJsonResponse } from '../../api'
import { playSuccessSound } from '../../uiFeedback'
import { SignaturePad } from '../creation_fpr/Formulaire/Formulaire'
import PasswordInput from './PasswordInput'
import AuditJournal from '../AuditJournal'
import UserAdministration from '../creation_fpr/UserAdministration'
import './ProfileSettings.css'
import './PasswordInput.css'

function ProfileSettings({ user, onClose, onSaved, onLogout, initialAdministration=false, onAdministrationChange }) {
  const [showAudit,setShowAudit]=useState(false)
  const [showAdministration,setShowAdministration]=useState(initialAdministration)
  useEffect(()=>{onAdministrationChange?.(showAdministration)},[showAdministration,onAdministrationChange])
  const [displayName, setDisplayName] = useState(user.display_name || '')
  const [email, setEmail] = useState(user.email || '')
  const [photo, setPhoto] = useState(user.photo_utilisateur || null)
  const [signature, setSignature] = useState(user.signature || '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    document.documentElement.classList.add('welcome-profile-open')
    return () => document.documentElement.classList.remove('welcome-profile-open')
  }, [])

  function loadPhoto(event) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Choisissez une image PNG, JPEG ou WebP.')
      input.value = ''
      return
    }
    if (file.size > 2_000_000) {
      setError('La photo doit faire au maximum 2 Mo.')
      input.value = ''
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setError('La photo n’a pas pu être lue.')
        return
      }
      setPhoto(reader.result)
      setError('')
    }
    reader.onerror = () => setError('La photo n’a pas pu être lue.')
    reader.readAsDataURL(file)
  }

  async function saveProfile(event) {
    event.preventDefault()
    setIsSaving(true)
    setError('')
    try {
      const response = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          display_name: displayName,
          email,
          photo_utilisateur: photo,
          signature: signature || null,
          ...(password ? { password } : {}),
        }),
      })
      const result = await readJsonResponse(response)
      if (!response.ok) throw new Error(result.detail || 'La mise à jour du profil a échoué.')
      playSuccessSound()
      onSaved(result)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Une erreur inattendue s’est produite.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="fpr-profile-backdrop">
      <section
        className={`fpr-profile-dialog${(showAdministration || showAudit) && user.role === "admin" ? " fpr-profile-admin-dialog" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="fpr-profile-title"
      >
        <header className="fpr-profile-heading">
          <div>
            <h2 id="fpr-profile-title">{(showAdministration || showAudit) && user.role === "admin" ? (showAudit ? "Audit" : "Administration") : <>Mon <em>compte</em></>}</h2>
            <p>{(showAdministration || showAudit) && user.role === "admin" ? "Gérez les comptes utilisateurs et le catalogue des fonctions." : "Modifiez vos informations et vos éléments de signature."}</p>
          </div>
          <button type="button" className="fpr-profile-close" onClick={onClose} aria-label="Fermer">
            ×
          </button>
        </header>

        {user.role === 'admin' && <nav className="profile-admin-tabs" aria-label="Paramètres administrateur"><button type="button" aria-pressed={!showAdministration&&!showAudit} onClick={()=>{setShowAudit(false);setShowAdministration(false)}}>Mon compte</button><button type="button" aria-pressed={showAdministration&&!showAudit} onClick={()=>{setShowAudit(false);setShowAdministration(true)}}>Administration</button><button type="button" aria-pressed={showAudit} onClick={()=>{setShowAdministration(false);setShowAudit(true)}}>Audit</button></nav>}
        {(showAdministration || showAudit) && user.role === 'admin' ? <UserAdministration onClose={()=>setShowAdministration(false)} /> : <form onSubmit={saveProfile}>
          <div className="fpr-profile-identity">
            <div className="fpr-profile-avatar">
              {photo ? <img src={photo} alt="" /> : <span>{displayName.trim().charAt(0).toUpperCase() || '?'}</span>}
            </div>
            <div>
              <strong>{user.username}</strong>
              <span>{user.role}</span>
            </div>
          </div>

          <div className="fpr-profile-fields">
            <label className="form-field">
              <span>Nom et prénom</span>
              <input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                autoComplete="name"
                maxLength="255"
                required
              />
            </label>
            <label className="form-field">
              <span>Adresse e-mail</span>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                maxLength="255"
                required
              />
            </label>
            <label className="form-field">
              <span>Photo de profil</span>
              <span className="profile-upload"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/></svg><span><strong>{photo ? "Modifier la photo" : "Ajouter une photo"}</strong><small>PNG, JPEG ou WebP · 2 Mo maximum</small></span></span>
              <input className="profile-file-input" type="file" aria-label="Ajouter ou modifier la photo de profil" accept="image/png,image/jpeg,image/webp" onChange={loadPhoto} />
            </label>
            {photo && (
              <button className="fpr-profile-remove-photo" type="button" onClick={() => setPhoto(null)}>
                Supprimer la photo
              </button>
            )}
          </div>

          <div className="fpr-profile-signature">
            <SignaturePad
              label="Signature de mon compte"
              name="profile-signature"
              value={signature}
              onChange={(_name, value) => setSignature(value || '')}
            />
          </div>

          <label className="form-field fpr-profile-password">
            <span>Nouveau mot de passe (facultatif, 12 caractères minimum)</span>
            <PasswordInput
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength="12"
            />
          </label>

          {error && <p className="form-feedback form-error" role="alert">{error}</p>}
          <footer className="fpr-profile-actions">
            <button type="button" className="fpr-profile-logout" onClick={onLogout}>
              Déconnexion
            </button>
            <button type="button" className="fpr-profile-cancel" onClick={onClose}>Annuler</button>
            <button type="submit" disabled={isSaving}>
              {isSaving ? 'Enregistrement…' : 'Enregistrer mon compte'}
            </button>
          </footer>
        </form>}
      </section>
    </div>
  )
}

export default ProfileSettings
