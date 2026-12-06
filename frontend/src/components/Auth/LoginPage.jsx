import { useState } from 'react'
import { readJsonResponse } from '../../api'
import BrandLogo from '../BrandLogo/BrandLogo'
import PasswordInput from './PasswordInput'
import './Login.css'
import './PasswordInput.css'

export default function Login({onLogin}) {
  const [register,setRegister]=useState(false)
  const [opened,setOpened]=useState(false)
  function openForm(mode){setError('');setNotice('');setRegister(mode);setOpened(true)}
  function closeForm(){if(isSubmitting)return;setOpened(false);setPassword('');setError('')}
  const [matricule,setMatricule]=useState('')
  const [username,setUsername]=useState('')
  const [password,setPassword]=useState('')
  const [error,setError]=useState('')
  const [isSubmitting,setIsSubmitting]=useState(false)
  const [shake,setShake]=useState(0)
  const [notice,setNotice]=useState('')
  async function registerAccount(event) {
    event.preventDefault()
    const data=new FormData(event.currentTarget)
    setError('');setNotice('')
    if(data.get('password')!==data.get('confirmation')) {setError('Les mots de passe ne correspondent pas.');return}
    setIsSubmitting(true)
    try {
      const payload=Object.fromEntries(data);delete payload.confirmation; payload.poles=data.getAll('poles')
      const response=await fetch('/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
      const result=await readJsonResponse(response)
      if(!response.ok) throw new Error(typeof result.detail==='string'?result.detail:'Vérifiez les informations saisies.')
      setNotice(result.message);setRegister(false);setPassword('')
    } catch(e){setError(e.message)} finally {setIsSubmitting(false)}
  }
  async function submit(event) {
    event.preventDefault()
    setIsSubmitting(true)
    setError('')
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matricule: matricule.trim().toUpperCase(), username, password }),
      })
      const result = await readJsonResponse(response)
      if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'Vérifiez les informations saisies.')
      onLogin(result)
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Une erreur inattendue s’est produite.')
      setShake((value) => value + 1)
    } finally {
      setIsSubmitting(false)
    }
  }



  return <main className="wp-login photo-login">
    <div className="photo-login-scene" aria-hidden="true" style={{backgroundImage: 'url("'+import.meta.env.BASE_URL+'media/connecteo-lobby.webp")'}}/>
    <section className="photo-login-panel welcome-entry-panel" aria-label={register?"Inscription":"Connexion"}>
      {!opened ? <div className="welcome-entry"><div className="welcome-entry-brand"><BrandLogo light/></div><p>Votre espace collaboratif d’entreprise</p><button type="button" className="welcome-entry-primary" onClick={()=>openForm(false)}>Se connecter <span aria-hidden="true">›</span></button><button type="button" className="welcome-entry-secondary" onClick={()=>openForm(true)}>Créer un compte <span aria-hidden="true">›</span></button></div> : <div className="welcome-entry-modal" onKeyDown={e=>{if(e.key==="Escape")closeForm()}}><button type="button" className="welcome-entry-close" aria-label="Fermer" disabled={isSubmitting} onClick={closeForm}>×</button>
      {register ? <form className="wp-form wp-register" onSubmit={registerAccount}>
        <div className="wp-form-brand"><BrandLogo/></div>
        <h2>Créer un compte</h2><p className="wp-intro">Votre accès sera soumis à validation.</p>
        <div className="wp-register-grid">
          <div><label htmlFor="reg-id">Matricule</label><input id="reg-id" name="matricule" placeholder="CNXXXXX" required/></div>
          <div><label htmlFor="reg-name">Nom et prénoms</label><input id="reg-name" name="display_name" autoComplete="name" required/></div>
          <div><label htmlFor="reg-email">E-mail professionnel</label><input id="reg-email" name="email" type="email" autoComplete="email" required/></div>
          <div><label htmlFor="reg-user">Identifiant</label><input id="reg-user" name="username" autoComplete="username" required/></div>
          <div><label htmlFor="reg-role">Rôle demandé</label><select id="reg-role" name="role" defaultValue="collaborateur">{["collaborateur","demandeur","rh","dirop","dg","finance","it"].map(r=><option key={r} value={r}>{r.toUpperCase()}</option>)}</select></div><fieldset className="wp-registration-poles"><legend>Pôles demandés</legend>{["SUPPORT","MVOLA","YAS","TERSEA","COMETE","COMEX","OPEN FIELD"].map(p=><label key={p}><input type="checkbox" name="poles" value={p}/>{p}</label>)}</fieldset><div><label htmlFor="reg-pass">Mot de passe</label><input id="reg-pass" name="password" minLength={12} maxLength={128} type="password" autoComplete="new-password" required/></div>
          <div><label htmlFor="reg-confirm">Confirmation</label><input id="reg-confirm" name="confirmation" minLength={12} maxLength={128} type="password" autoComplete="new-password" required/></div>
        </div>
        {error && <p className="wp-error" role="alert">{error}</p>}
        <button className="wp-submit" type="submit" disabled={isSubmitting}>Envoyer ma demande</button>
        <button className="wp-mode-link" type="button" onClick={()=>{setError("");setRegister(false)}}>Déjà un compte ? Se connecter</button>
      </form> :
      <form className={`wp-form ${shake ? (shake%2?'shake-a':'shake-b'):''}`} onSubmit={submit}>
        <div className="wp-form-brand"><BrandLogo/></div>
        <h2>Bienvenue.</h2>
        <p className="wp-intro">Connectez-vous pour continuer.</p>{notice && <p className="wp-notice" role="status">{notice}</p>}
        <label htmlFor="wp-matricule">Matricule</label>
        <input id="wp-matricule" value={matricule} onChange={e=>setMatricule(e.target.value.toUpperCase())} autoComplete="off" maxLength={80} required placeholder="Votre matricule"/>
        <label htmlFor="wp-user">Nom d’utilisateur</label>
        <input id="wp-user" value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" required placeholder="Votre identifiant"/>
        <label htmlFor="wp-password">Mot de passe</label>
        <PasswordInput id="wp-password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required/>
        {error && <p className="wp-error" role="alert">{error}</p>}
        <button className="wp-submit" type="submit" disabled={isSubmitting}>{isSubmitting?'Connexion…':'Se connecter'}<span aria-hidden="true">↗</span></button>
        <button className="wp-mode-link" type="button" onClick={()=>{setError("");setNotice("");setRegister(true)}}>Pas encore de compte ? Créer un compte</button>
      </form>}</div>}
    </section>
  </main>
}
