import { useCallback, useEffect, useRef, useState } from 'react'
import { getApiErrorMessage, readJsonResponse } from '../../api'
import PasswordInput from '../Auth/PasswordInput'
import { playSuccessSound } from '../../uiFeedback'
import '../Auth/PasswordInput.css'
import './UserAdministration.css'

const roleOptions = [
  ['demandeur', 'Demandeur'],
  ['rh', 'RH'],
  ['hrbp', 'HRBP'],
  ['hro', 'HRO'],
  ['dirop', 'DIROP'],
  ['dg', 'DG'],
  ['finance', 'Finance'],
  ['collaborateur', 'Collaborateur'],
  ['it', 'IT'],
  ['manager', 'Manager (Supérieur hiérarchique)'],
  ['formateur', 'Formateur'],
  ['hse', 'HSE'],
]

function roleRequiresPoles(role) {
  return ['demandeur','dirop','formateur'].includes(role)
}

const allPoles = [
  'SUPPORT',
  'MVOLA',
  'YAS',
  'TERSEA',
  'COMETE',
  'COMEX',
  'OPEN FIELD',
]

const emptyFunctionForm = {
  fonction: '',
  niveau: '',
  statut: '',
  direction: '',
  pole: '',
}

function PoleSelector({ selectedPoles, onChange, username, compact = false, role }) {
  const authorizedPoles = role === 'dirop' ? ['YAS','MVOLA','OPEN FIELD','SUPPORT'] : allPoles
  function toggle(pole, isSelected) {
    onChange(isSelected
      ? authorizedPoles.filter((item) => selectedPoles.includes(item) || item === pole)
      : selectedPoles.filter((item) => item !== pole))
  }

  return (
    <fieldset className={`fpr-pole-selector${compact ? ' fpr-pole-selector-compact' : ''}`}>
      <legend>{username ? `Pôles autorisés pour ${username}` : 'Pôles autorisés'}</legend>
      <label className="fpr-pole-option fpr-pole-select-all">
        <input
          type="checkbox"
          checked={selectedPoles.length === authorizedPoles.length}
          onChange={(event) => onChange(event.target.checked ? authorizedPoles : [])}
        />
        <span>{compact ? 'Tous' : 'Tous les pôles'}</span>
      </label>
      <div className="fpr-pole-options">
        {authorizedPoles.map((pole) => (
          <label className="fpr-pole-option" key={pole}>
            <input
              type="checkbox"
              checked={selectedPoles.includes(pole)}
              onChange={(event) => toggle(pole, event.target.checked)}
            />
            <span>{pole}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function UserAdministration({ onClose }) {
  const editFormRef = useRef(null)
  const [users, setUsers] = useState([])
  const [form, setForm] = useState({
    matricule: '',
    username: '',
    email: '',
    display_name: '',
    role: 'demandeur',
    poles: [],
    password: '',
  })
  const [functionForm, setFunctionForm] = useState(emptyFunctionForm)
  const [editing,setEditing]=useState(null)
  useEffect(()=>{if(editing) editFormRef.current?.scrollIntoView({block:'nearest',behavior:'smooth'})},[editing?.id])
  const [creation,setCreation]=useState(null)
  const [passwordEdits, setPasswordEdits] = useState({})
  const [poleEdits, setPoleEdits] = useState({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isSavingFunction, setIsSavingFunction] = useState(false)
  const [updatingUserId, setUpdatingUserId] = useState(null)
  const [deletingUserId, setDeletingUserId] = useState(null)
  const [deleteTarget,setDeleteTarget]=useState(null)
  const [deleteError,setDeleteError]=useState('')
  const deleteDialog=useRef(null)
  useEffect(()=>{if(deleteTarget&&!deleteDialog.current?.open)deleteDialog.current?.showModal()},[deleteTarget])

  const loadUsers = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      const response = await fetch('/api/auth/users', {cache:'no-store'})
      const result = await readJsonResponse(response)
      if (!response.ok) {
        throw new Error(getApiErrorMessage(result.detail, 'Impossible de charger les comptes.'))
      }
      setUsers(result)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Une erreur inattendue s’est produite.')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadUsers()
  }, [loadUsers])

  async function createUser(event) {
    event.preventDefault()
    if (roleRequiresPoles(form.role) && !form.poles.length) {
      setError('Attribuez au moins un pôle autorisé au compte.')
      return
    }
    setIsSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/auth/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const result = await readJsonResponse(response)
      if (!response.ok) {
        throw new Error(getApiErrorMessage(result.detail, 'La création du compte a échoué.'))
      }
      setUsers((current) => [...current, result].sort((a, b) => a.role.localeCompare(b.role)))
      setForm({ matricule: '', username: '', email: '', display_name: '', role: 'demandeur', poles: [], password: '' })
      setCreation(null)
      playSuccessSound()
      setNotice(`Le compte ${result.username} a été créé.`)
      window.dispatchEvent(new Event('fpr:tasks-changed'))
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Une erreur inattendue s’est produite.')
    } finally {
      setIsSaving(false)
    }
  }

  async function createFunction(event) {
    event.preventDefault()
    setIsSavingFunction(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/creation-fpr/fonctions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...functionForm,
          statut: functionForm.statut.trim() || null,
        }),
      })
      const result = await readJsonResponse(response)
      if (!response.ok) {
        throw new Error(getApiErrorMessage(result.detail, 'L’ajout de la fonction a échoué.'))
      }
      setFunctionForm(emptyFunctionForm)
      setCreation(null)
      playSuccessSound()
      setNotice(`La fonction ${result.fonction} a été ajoutée au catalogue.`)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Une erreur inattendue s’est produite.')
    } finally {
      setIsSavingFunction(false)
    }
  }

  async function updateUser(userId, changes) {
    if (updatingUserId !== null || deletingUserId !== null) return
    setUpdatingUserId(userId)
    setError('')
    setNotice('')
    try {
      const response = await fetch(`/api/auth/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(changes),
      })
      const result = await readJsonResponse(response)
      if (!response.ok) {
        throw new Error(getApiErrorMessage(result.detail, 'La mise à jour du compte a échoué.'))
      }
      setUsers((current) => current.map((item) => String(item.id) === String(result.id) ? result : item))
      if (changes.password) {
        setPasswordEdits((current) => ({ ...current, [userId]: '' }))
      }
      if (changes.poles !== undefined) {
        setPoleEdits((current) => ({ ...current, [userId]: result.poles }))
      }
      setEditing(null)
      window.dispatchEvent(new Event("fpr:tasks-changed"))
      playSuccessSound()
      setNotice(changes.registration_status === 'approved' ? `Le compte ${result.username} est validé et actif.` : changes.registration_status === 'rejected' ? `Le compte ${result.username} a été refusé.` : `Le compte ${result.username} a été mis à jour.`)
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Une erreur inattendue s’est produite.')
    } finally {
      setUpdatingUserId(null)
    }
  }

  async function deleteUser(account) {
    if (updatingUserId !== null || deletingUserId !== null) return
    setDeleteError('')

    setDeletingUserId(account.id)
    setError('')
    setNotice('')
    try {
      const response = await fetch(`/api/auth/users/${account.id}`, { method: 'DELETE' })
      const result = await readJsonResponse(response)
      if (!response.ok) {
        throw new Error(getApiErrorMessage(result.detail, 'La suppression du compte a échoué.'))
      }
      setUsers((current) => current.filter((item) => String(item.id) !== String(account.id)))
      setPasswordEdits((current) => {
        const next = { ...current }
        delete next[account.id]
        return next
      })
      setPoleEdits((current) => {
        const next = { ...current }
        delete next[account.id]
        return next
      })
      playSuccessSound()
      setNotice(`Le compte ${result.username} a été supprimé.`)
      setDeleteTarget(null)
      window.dispatchEvent(new Event('fpr:tasks-changed'))
    } catch (deleteError) {
      setDeleteError(deleteError instanceof Error ? deleteError.message : 'Une erreur inattendue s’est produite.')
    } finally {
      setDeletingUserId(null)
    }
  }

  return (
    <section className="fpr-users-admin" aria-label="Administration FPR">
      {deleteTarget && <dialog ref={deleteDialog} className="welcome-delete-dialog" aria-labelledby="welcome-delete-title" onCancel={e=>{e.preventDefault();if(deletingUserId===null)setDeleteTarget(null)}}>
        <div className="welcome-delete-heading"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 6h18M8 6V3h8v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg><button type="button" aria-label="Fermer" disabled={deletingUserId!==null} onClick={()=>setDeleteTarget(null)}>×</button></div>
        <h2 id="welcome-delete-title">Supprimer ce compte ?</h2><p><strong>{deleteTarget.display_name}</strong> ({deleteTarget.username})</p><p>Cette action est irréversible. Un compte associé à une FPR ne pourra pas être supprimé.</p>
        {deleteError&&<p role="alert" className="welcome-delete-error">{deleteError}</p>}
        <div className="welcome-delete-actions"><button type="button" autoFocus disabled={deletingUserId!==null} onClick={()=>setDeleteTarget(null)}>Annuler</button><button type="button" disabled={deletingUserId!==null} onClick={()=>deleteUser(deleteTarget)}>{deletingUserId!==null?'Suppression…':'Supprimer le compte'}</button></div>
      </dialog>}
      <header className="fpr-users-admin-heading">
        <div>
          <span>Administration</span>
          <h2>Gestion des comptes et des fonctions</h2>
          <p>Gérez les comptes signataires et ajoutez des fonctions au catalogue FPR.</p>
        </div>
        <button type="button" onClick={onClose}>Fermer</button>
      </header>

      <nav className="admin-create-tabs" aria-label="Actions de création">
        <button type="button" aria-pressed={creation==='user'} onClick={()=>{setEditing(null);setCreation(v=>v==='user'?null:'user')}}>＋ Créer un compte</button>
        <button type="button" aria-pressed={creation==='function'} onClick={()=>{setEditing(null);setCreation(v=>v==='function'?null:'function')}}>＋ Créer une fonction</button>
      </nav>
      {creation==='user' && <form className="fpr-user-create-form" onSubmit={createUser}>
        <h3>Créer un compte</h3>
        <div className="creation-fpr-fields">
          <label className="form-field">
            <span>Matricule</span><input value={form.matricule} maxLength={80} required onChange={e=>setForm(p=>({...p,matricule:e.target.value.toUpperCase()}))}/></label><label className="form-field"><span>Nom d’utilisateur</span>
            <input
              value={form.username}
              onChange={(event) => setForm((current) => ({ ...current, username: event.target.value }))}
              autoComplete="off"
              minLength={3}
              maxLength={255}
              required
            />
          </label>
          <label className="form-field">
            <span>Adresse e-mail</span>
            <input
              type="email"
              value={form.email}
              onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
              autoComplete="email"
              maxLength={255}
              required
            />
          </label>
          <label className="form-field">
            <span>Nom affiché</span>
            <input
              value={form.display_name}
              onChange={(event) => setForm((current) => ({ ...current, display_name: event.target.value }))}
              autoComplete="name"
              maxLength={255}
              required
            />
          </label>
          <label className="form-field">
            <span>Rôle</span>
            <select
              value={form.role}
              onChange={(event) => setForm((current) => ({
                ...current,
                role: event.target.value,
                poles: event.target.value==='dirop' ? current.poles.filter(p=>['YAS','MVOLA','OPEN FIELD','SUPPORT'].includes(p)) : ['demandeur','formateur'].includes(event.target.value) ? current.poles : ['rh','hrbp','hro','dg','finance','it'].includes(event.target.value)?allPoles:[],
              }))}
            >
              {roleOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
          </label>
          {roleRequiresPoles(form.role) ? (
            <PoleSelector
              role={form.role} selectedPoles={form.poles}
              onChange={(poles) => setForm((current) => ({ ...current, poles }))}
            />
          ) : (
            <p className="fpr-users-no-poles">{['rh','hrbp','hro','dg','finance','it'].includes(form.role)?'Tous les pôles sont autorisés.':'Aucun pôle requis pour ce rôle.'}</p>
          )}
          <label className="form-field">
            <span>Mot de passe (12 caractères minimum)</span>
            <PasswordInput
              value={form.password}
              onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
              autoComplete="new-password"
              minLength="12"
              maxLength="128"
              required
            />
          </label>
        </div>
        <button type="submit" disabled={isSaving}>
          {isSaving ? 'Création…' : 'Créer le compte'}
        </button>
      </form>}

      {creation==='function' && <form className="fpr-function-create-form" onSubmit={createFunction}>
        <h3>Ajouter une fonction au catalogue FPR</h3>
        <div className="creation-fpr-fields">
          <label className="form-field">
            <span>Fonction</span>
            <input
              value={functionForm.fonction}
              onChange={(event) => setFunctionForm((current) => ({ ...current, fonction: event.target.value }))}
              maxLength={255}
              required
            />
          </label>
          <label className="form-field">
            <span>Niveau</span>
            <input
              value={functionForm.niveau}
              onChange={(event) => setFunctionForm((current) => ({ ...current, niveau: event.target.value }))}
              maxLength={100}
              required
            />
          </label>
          <label className="form-field">
            <span>Statut (facultatif)</span>
            <input
              value={functionForm.statut}
              onChange={(event) => setFunctionForm((current) => ({ ...current, statut: event.target.value }))}
              maxLength={100}
            />
          </label>
          <label className="form-field">
            <span>Direction / rattachement</span>
            <input
              value={functionForm.direction}
              onChange={(event) => setFunctionForm((current) => ({ ...current, direction: event.target.value }))}
              maxLength={255}
              required
            />
          </label>
          <label className="form-field">
            <span>Pôle</span>
            <select
              value={functionForm.pole}
              onChange={(event) => setFunctionForm((current) => ({ ...current, pole: event.target.value }))}
              required
            >
              <option value="">Sélectionner un pôle…</option>
              {allPoles.map((pole) => <option value={pole} key={pole}>{pole}</option>)}
            </select>
          </label>
        </div>
        <button type="submit" disabled={isSavingFunction}>
          {isSavingFunction ? 'Ajout…' : 'Ajouter la fonction'}
        </button>
      </form>}

      {error && <p className="form-feedback form-error" role="alert">{error}</p>}
      {notice && <p className="fpr-users-notice" role="status">{notice}</p>}

      {editing && <form ref={editFormRef} className="fpr-user-create-form" onSubmit={e=>{e.preventDefault();const changes={matricule:editing.matricule,poles:roleRequiresPoles(editing.role)?editing.poles.filter(p=>editing.role!=='dirop'||['YAS','MVOLA','OPEN FIELD','SUPPORT'].includes(p)):['rh','hrbp','hro','dg','finance','it'].includes(editing.role)?allPoles:[],username:editing.username,email:editing.email,display_name:editing.display_name};if(roleRequiresPoles(editing.role)&&!editing.poles.length){setError("Attribuez au moins un pôle.");return};if(editing.role!=="admin")changes.role=editing.role;if(editing.pending)changes.registration_status="approved";updateUser(editing.id,changes)}}>
        <h3>{editing.pending ? 'Valider le compte' : 'Modifier le compte'}</h3>
        <div className="creation-fpr-fields">{[["username","Nom d’utilisateur"],["display_name","Nom et prénom"],["email","Adresse e-mail"]].map(([key,label])=><label className="form-field" key={key}>{label}<input required type={key==="email"?"email":"text"} minLength={key==="username"?3:1} maxLength={255} value={editing[key]} onChange={e=>setEditing(p=>({...p,[key]:e.target.value}))}/></label>)}</div>
        <label className="form-field">Matricule<input required value={editing.matricule} onChange={e=>setEditing(p=>({...p,matricule:e.target.value.toUpperCase()}))}/></label>
        <label className="form-field">Rôle<select disabled={editing.role==="admin"} value={editing.role} onChange={e=>setEditing(p=>({...p,role:e.target.value,poles:e.target.value==='dirop'?p.poles.filter(x=>['YAS','MVOLA','OPEN FIELD','SUPPORT'].includes(x)):roleRequiresPoles(e.target.value)?p.poles:[]}))}>{editing.role==="admin"&&<option value="admin">Administrateur</option>}{roleOptions.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        {roleRequiresPoles(editing.role)&&<PoleSelector role={editing.role} selectedPoles={editing.poles} onChange={poles=>setEditing(p=>({...p,poles}))}/>}
        <button type="submit" disabled={updatingUserId!==null}>{updatingUserId!==null?'Enregistrement…':editing.pending?"Valider le compte":"Enregistrer les modifications"}</button> <button type="button" onClick={()=>setEditing(null)}>Annuler</button>
      </form>}
      <div className="fpr-users-table-wrap">
        <table className="fpr-table">
          <thead>
            <tr><th>Utilisateur</th><th>Matricule</th><th>Rôle</th><th>Pôles autorisés</th><th>État</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td className="fpr-table-message" colSpan="6">Chargement des comptes…</td></tr>
            ) : users.length ? users.map((account) => (
              <tr key={account.id}>
                <td>
                  <span className="fpr-name-cell">{account.display_name}</span>
                  <span className="fpr-secondary-cell">{account.username}</span>
                  <span className="fpr-secondary-cell">{account.email}</span>{account.registration_matricule && <span className="fpr-secondary-cell">{account.registration_matricule}</span>}
                </td>
                <td>{account.matricule || account.registration_matricule || "—"}</td><td>{roleOptions.find(([value]) => value === account.role)?.[1] || 'Administrateur'}</td>
                <td>{account.poles?.join(", ") || (account.role === "admin" ? "—" : "Non requis")}</td>
                <td>{account.registration_status === 'pending' ? 'En attente' : account.registration_status === 'rejected' ? 'Refusé' : account.is_active ? 'Actif' : 'Désactivé'}</td>
                <td>
                  <div className="fpr-user-actions"><button type="button" onClick={()=>{setError('');setNotice('');setCreation(null);setEditing({id:account.id,username:account.username,display_name:account.display_name,email:account.email,matricule:account.matricule||account.registration_matricule||"",role:account.role,poles:account.poles||[],pending:account.registration_status==="pending"})}}>Modifier</button>{account.registration_status === "pending" && <><button disabled={updatingUserId !== null} onClick={()=>{setCreation(null);setEditing({id:account.id,username:account.username,display_name:account.display_name,email:account.email,matricule:account.matricule||account.registration_matricule||"",role:account.role,poles:account.poles||[],pending:true})}}>Valider</button><button disabled={updatingUserId !== null} onClick={()=>updateUser(account.id,{registration_status:"rejected"})}>Refuser</button></>}
                    <button
                      type="button"
                      disabled={updatingUserId !== null || deletingUserId !== null}
                      hidden={account.registration_status === "pending" || account.registration_status === "rejected"} onClick={() => updateUser(account.id, { is_active: !account.is_active })}
                    >
                      {updatingUserId === account.id
                        ? 'Mise à jour…'
                        : account.is_active ? 'Désactiver' : 'Réactiver'}
                    </button>
                    {account.role !== 'admin' && (<button
                      type="button"
                      className="fpr-user-delete"
                      disabled={updatingUserId !== null || deletingUserId !== null}
                      onClick={() => {setDeleteError('');setDeleteTarget(account)}}
                    >
                      {deletingUserId === account.id ? 'Suppression…' : 'Supprimer'}
                    </button>)}
                    <div className="fpr-user-password-reset">
                      <label className="sr-only" htmlFor={`fpr-user-password-${account.id}`}>
                        Nouveau mot de passe pour {account.username}
                      </label>
                      <div className="fpr-user-password-control">
                        <PasswordInput
                          className="fpr-reset-password-input"
                          id={`fpr-user-password-${account.id}`}
                          autoComplete="new-password"
                          aria-describedby={`fpr-reset-password-hint-${account.id}`}
                          minLength="12"
                          placeholder="Nouveau mot de passe"
                          value={passwordEdits[account.id] || ''}
                          onChange={(event) => setPasswordEdits((current) => ({
                            ...current,
                            [account.id]: event.target.value,
                          }))}
                        />
                        <span
                          id={`fpr-reset-password-hint-${account.id}`}
                          className="fpr-reset-password-hint"
                        >
                          Le bouton s’active dès 12 caractères
                        </span>
                      </div>
                      <button
                        type="button"
                        className={updatingUserId === account.id ? 'fpr-user-action-loading' : ''}
                        disabled={(passwordEdits[account.id] || '').length < 12
                          || updatingUserId !== null || deletingUserId !== null}
                        onClick={() => updateUser(account.id, { password: passwordEdits[account.id] })}
                      >
                        {updatingUserId === account.id ? 'Réinitialisation…' : 'Réinitialiser'}
                      </button>
                    </div>
                  </div>
                </td>
              </tr>
            )) : (
              <tr><td className="fpr-table-message" colSpan="6">Aucun compte disponible.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default UserAdministration
