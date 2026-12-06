import { useRef, useState } from 'react'
import { readJsonResponse } from '../../api'
import BrandLogo from '../BrandLogo/BrandLogo'
import PasswordInput from './PasswordInput'
import './Login.css'
import './PasswordInput.css'

function Lamp({ lit, onToggle }) {
  const start = useRef(null)
  const [pull, setPull] = useState(0)
  return <div className="wp-lamp">
    <svg viewBox="0 0 240 230" aria-hidden="true">
      <defs>
        <linearGradient id="wp-metal" x2="1" y2="1"><stop stopColor="#607a73"/><stop offset="1" stopColor="#172e29"/></linearGradient>
        <radialGradient id="wp-glow"><stop stopColor="#ffe5a2" stopOpacity=".85"/><stop offset="1" stopColor="#ffe5a2" stopOpacity="0"/></radialGradient>
      </defs>
      <path d="M120 0v55" stroke="#607a73" strokeWidth="3"/>
      <rect x="110" y="48" width="20" height="24" rx="6" fill="#354c45"/>
      <ellipse className="wp-halo" cx="120" cy="144" rx="110" ry="80" fill="url(#wp-glow)"/>
      <path d="M45 125Q54 67 120 65Q186 67 195 125Z" fill="url(#wp-metal)"/>
      <path d="M56 113Q66 76 115 74" stroke="#b0c2b6" strokeOpacity=".4" strokeWidth="2" fill="none"/>
      <ellipse cx="120" cy="125" rx="75" ry="12" className="wp-rim"/>
      <path d="M108 127a12 12 0 0 0 24 0" className="wp-bulb"/>
      <path d={`M174 130v${37+pull}`} stroke="#8c9c91" strokeWidth="2" strokeLinecap="round"/>
      <circle cx="174" cy={172+pull} r="6" fill="#d6b77b"/>
    </svg>
    <button type="button" className="wp-cord" aria-label={lit ? 'Éteindre la lampe' : 'Allumer la lampe'} aria-pressed={lit}
      onPointerDown={e=>{start.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId)}}
      onPointerMove={e=>{if(start.current!==null)setPull(Math.max(0,Math.min(30,e.clientY-start.current)))}}
      onPointerUp={()=>{start.current=null;setPull(0)}}
      onPointerCancel={()=>{start.current=null;setPull(0)}}
      onClick={onToggle}/>
  </div>
}

export default function Login({ onLogin }) {
  const [username,setUsername]=useState('')
  const [password,setPassword]=useState('')
  const [error,setError]=useState('')
  const [isSubmitting,setIsSubmitting]=useState(false)
  const [lit,setLit]=useState(false)
  const [shake,setShake]=useState(0)
  async function submit(event) {
    event.preventDefault()
    setIsSubmitting(true)
    setError('')
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      const result = await readJsonResponse(response)
      if (!response.ok) throw new Error(result.detail || 'La connexion a échoué.')
      onLogin(result)
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Une erreur inattendue s’est produite.')
      setShake((value) => value + 1)
    } finally {
      setIsSubmitting(false)
    }
  }


  return <main className={`wp-login ${lit?'is-lit':''}`}>
    <section className="wp-scene" aria-label="Welcome+">
      <div className="wp-grid" aria-hidden="true"/>
      <div className="wp-orbit" aria-hidden="true"/>
      <div className="wp-scene-brand"><BrandLogo light/></div>
      <Lamp lit={lit} onToggle={()=>setLit(v=>!v)}/>
      <div className="wp-beam" aria-hidden="true"/>
      <div className="wp-scene-copy">
        <span className="wp-kicker">L’ESPACE RH, AUTREMENT</span>
        <h1>Le travail.<br/>Plus <em>humain.</em></h1>
        <p>Un seul espace pour avancer ensemble.</p>
      </div>
      <button type="button" className="wp-light-switch" onClick={()=>setLit(v=>!v)} aria-pressed={lit}><span/>{lit?'Éteindre la lumière':'Allumer la lumière'}</button>
    </section>
    <section className="wp-panel" aria-label="Connexion">
      <div className="wp-top"><span>PORTAIL RH</span><span className="wp-status"><i/> Accès sécurisé</span></div>
      <form className={`wp-form ${shake ? (shake%2?'shake-a':'shake-b'):''}`} onSubmit={submit}>
        <div className="wp-form-brand"><BrandLogo/></div>
        <h2>Bienvenue.</h2>
        <p className="wp-intro">Connectez-vous à votre espace de travail.</p>
        <label htmlFor="wp-user">Nom d’utilisateur</label>
        <input id="wp-user" value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" required placeholder="Votre identifiant"/>
        <label htmlFor="wp-password">Mot de passe</label>
        <PasswordInput id="wp-password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required/>
        {error && <p className="wp-error" role="alert">{error}</p>}
        <button className="wp-submit" type="submit" disabled={isSubmitting}>{isSubmitting?'Connexion…':'Se connecter'}<span aria-hidden="true">↗</span></button>
      </form>
      <footer className="wp-footer">Welcome+ <span>·</span> Votre espace RH</footer>
    </section>
  </main>
}
