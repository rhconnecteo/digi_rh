import { useState } from 'react'
import { readJsonResponse } from '../../api'
import BrandLogo from '../BrandLogo/BrandLogo'
import PasswordInput from './PasswordInput'
import './Login.css'
import './PasswordInput.css'

function LoginIcon({kind}) {
  return <svg className="wp-field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{kind==="id"?<><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M6 15c0-3 6-3 6 0M15 10h3M15 14h3"/></>:kind==="user"?<><circle cx="12" cy="8" r="3.5"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/></>:<><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></>}</svg>
}

export default function Login({onLogin}) {
  const [register,setRegister]=useState(false)
  const [opened,setOpened]=useState(false)
  const [step,setStep]=useState(0)
  const [draft,setDraft]=useState({})
  function nextStep(event){const form=event.currentTarget.form;if(!form.reportValidity())return;const data=new FormData(form);const values=Object.fromEntries(data);if(step===1){values.poles=['rh','dg','finance','it'].includes(values.role)?['SUPPORT','MVOLA','YAS','TERSEA','COMETE','COMEX','OPEN FIELD']:['collaborateur','manager'].includes(values.role)?[]:data.getAll('poles');if(['demandeur','dirop','formateur'].includes(values.role)&&!values.poles.length){setError('Choisissez au moins un pôle.');return}}setDraft(p=>({...p,...values}));setError('');setStep(n=>n+1)}
  function openForm(mode){setStep(0);setDraft({});setError('');setNotice('');setRegister(mode);setOpened(true)}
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
    if(step!==2)return
    const data=new FormData(event.currentTarget)
    setError('');setNotice('')
    if(data.get('password')!==data.get('confirmation')) {setError('Les mots de passe ne correspondent pas.');return}
    setIsSubmitting(true)
    try {
      const payload={...draft,...Object.fromEntries(data)};delete payload.confirmation; payload.poles=draft.poles||[]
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
      {!opened ? <div className="welcome-entry"><div className="welcome-entry-brand"><BrandLogo/></div><h2>Bienvenue.</h2><p>Votre espace collaboratif d’entreprise</p><button type="button" className="welcome-entry-primary" onClick={()=>openForm(false)}>Se connecter <span aria-hidden="true">›</span></button><button type="button" className="welcome-entry-secondary" onClick={()=>openForm(true)}>Créer un compte <span aria-hidden="true">›</span></button></div> : <div className="welcome-entry-modal" onKeyDown={e=>{if(e.key==="Escape")closeForm()}}><button type="button" className="welcome-entry-close" aria-label="Fermer" disabled={isSubmitting} onClick={closeForm}>×</button>
      {register ? <form className="wp-form wp-register" onSubmit={registerAccount}>
        
        <h2>Créer un compte</h2><p className="wp-intro">Étape {step+1}/3 · {["Identité","Rôle et pôles","Sécurité"][step]}</p><div className="wp-step-progress" aria-label={`Étape ${step+1} sur 3`}>{[0,1,2].map(n=><span key={n} className={n<=step?"done":""}/>)}</div>
        <div className="wp-register-grid" key={step}>{step===0&&<>
          <div><label htmlFor="reg-id">Matricule</label><input id="reg-id" name="matricule" defaultValue={draft.matricule||""} placeholder="CNXXXXX" required/></div>
          <div><label htmlFor="reg-name">Nom et prénoms</label><input id="reg-name" name="display_name" defaultValue={draft.display_name||""} autoComplete="name" required/></div>
          <div><label htmlFor="reg-email">E-mail professionnel</label><input id="reg-email" name="email" defaultValue={draft.email||""} type="email" autoComplete="email" required/></div>
          <div><label htmlFor="reg-user">Identifiant</label><input id="reg-user" name="username" defaultValue={draft.username||""} autoComplete="username" required/></div>
          </>}{step===1&&<><div><label htmlFor="reg-role">Rôle demandé</label><select id="reg-role" name="role" value={draft.role||"collaborateur"} onChange={e=>{const role=e.target.value;setDraft(p=>({...p,role,poles:[] }));setError("")}}>{["collaborateur","demandeur","rh","dirop","dg","finance","it","manager","formateur"].map(r=><option key={r} value={r}>{r==="manager"?"Manager (Supérieur hiérarchique)":r.toUpperCase()}</option>)}</select></div>{['demandeur','dirop','formateur'].includes(draft.role)&&<fieldset className="wp-registration-poles"><legend>Pôles demandés</legend>{(draft.role==="dirop"?["YAS","MVOLA","OPEN FIELD","SUPPORT"]:["SUPPORT","MVOLA","YAS","TERSEA","COMETE","COMEX","OPEN FIELD"]).map(p=><label key={p}><input type="checkbox" name="poles" value={p} defaultChecked={draft.poles?.includes(p)||false}/>{p}</label>)}</fieldset>}</>}{step===2&&<><div><label htmlFor="reg-pass">Mot de passe</label><input id="reg-pass" name="password" minLength={12} maxLength={128} type="password" autoComplete="new-password" required/></div>
          <div><label htmlFor="reg-confirm">Confirmation</label><input id="reg-confirm" name="confirmation" minLength={12} maxLength={128} type="password" autoComplete="new-password" required/></div></>}
        </div>
        {error && <p className="wp-error" role="alert">{error}</p>}
        <div className="wp-step-actions">{step>0&&<button type="button" className="wp-back" onClick={()=>{setError("");setStep(n=>n-1)}}>Précédent</button>}{step<2?<button className="wp-submit" type="button" onClick={nextStep}>Suivant →</button>:<button className="wp-submit" type="submit" disabled={isSubmitting}>Envoyer ma demande</button>}</div>
        <button className="wp-mode-link" type="button" onClick={()=>{setError("");setRegister(false)}}>Déjà un compte ? Se connecter</button>
      </form> :
      <form className={`wp-form ${shake ? (shake%2?'shake-a':'shake-b'):''}`} onSubmit={submit}>
        
        <h2>Bienvenue.</h2>
        <p className="wp-intro">Connectez-vous pour continuer.</p>{notice && <p className="wp-notice" role="status">{notice}</p>}
        <label htmlFor="wp-matricule">Matricule</label>
        <div className="wp-field-shell"><LoginIcon kind="id"/><input id="wp-matricule" value={matricule} onChange={e=>setMatricule(e.target.value.toUpperCase())} autoComplete="off" maxLength={80} required placeholder="Votre matricule"/></div>
        <label htmlFor="wp-user">Nom d’utilisateur</label>
        <div className="wp-field-shell"><LoginIcon kind="user"/><input id="wp-user" value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" required placeholder="Votre identifiant"/></div>
        <label htmlFor="wp-password">Mot de passe</label>
        <div className="wp-field-shell"><LoginIcon kind="lock"/><PasswordInput id="wp-password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required/></div>
        {error && <p className="wp-error" role="alert">{error}</p>}
        <button className="wp-submit" type="submit" disabled={isSubmitting}>{isSubmitting?'Connexion…':'Se connecter'}<span aria-hidden="true">↗</span></button>
        <button className="wp-mode-link" type="button" onClick={()=>{setError("");setNotice("");setStep(0);setDraft({});setRegister(true)}}>Pas encore de compte ? Créer un compte</button>
      </form>}</div>}
    </section>
  </main>
}
