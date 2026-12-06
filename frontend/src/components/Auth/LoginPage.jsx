import { useEffect, useRef, useState } from 'react'
import { readJsonResponse } from '../../api'
import BrandLogo from '../BrandLogo/BrandLogo'
import PasswordInput from './PasswordInput'
import './Login.css'
import './PasswordInput.css'

function Arrival() {
  return <svg className="arrival-art" viewBox="0 0 800 560" aria-hidden="true">
    <defs><linearGradient id="arrival-coat" x2="0" y2="1"><stop stopColor="#a8e8cc"/><stop offset="1" stopColor="#48a98d"/></linearGradient></defs>
    <circle cx="400" cy="260" r="220" fill="#dcece0"/>
    <circle cx="400" cy="260" r="185" fill="none" stroke="#c2d9ca"/>
    <path d="M40 480H760" stroke="#b5cbbd" strokeWidth="2"/>
    <g className="arrival-person">
      <ellipse cx="110" cy="480" rx="65" ry="9" fill="#143f35" opacity=".12"/>
      <g className="arrival-leg back"><path d="M105 300L88 385 75 470" stroke="#24473e" strokeWidth="26" strokeLinecap="round" fill="none"/><path d="M75 470h-24" stroke="#142c26" strokeWidth="17" strokeLinecap="round"/></g>
      <g className="arrival-leg front"><path d="M130 300L146 385 157 470" stroke="#345b4e" strokeWidth="27" strokeLinecap="round" fill="none"/><path d="M157 470h24" stroke="#142c26" strokeWidth="17" strokeLinecap="round"/></g>
      <path d="M79 190Q110 170 143 190L153 305Q113 325 69 305Z" fill="url(#arrival-coat)"/>
      <path d="M85 201L58 252 75 288" stroke="#65b99c" strokeWidth="20" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
      <path d="M139 202L171 250 194 278" stroke="#65b99c" strokeWidth="20" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
      <circle cx="194" cy="278" r="10" fill="#b87957"/>
      <rect x="100" y="158" width="23" height="34" rx="10" fill="#b87957"/>
      <ellipse cx="114" cy="139" rx="32" ry="39" fill="#c98e69"/>
      <path d="M82 143Q68 90 113 93Q154 91 148 133L132 116Q109 132 85 126Z" fill="#233a31"/>
      <circle cx="132" cy="141" r="2.8" fill="#233a31"/>
      <path d="M130 157q8 5 13-2" stroke="#794a36" strokeWidth="2" fill="none"/>
    </g>
    <g className="arrival-case">
      <path d="M207 304v-18q0-9 9-9h20q9 0 9 9v18" fill="none" stroke="#163e34" strokeWidth="7"/>
      <rect x="186" y="300" width="80" height="105" rx="12" fill="#d5a56b" stroke="#a77a49" strokeWidth="2"/>
      <path d="M203 312v80m46-80v80" stroke="#f1d2a3" strokeWidth="5"/>
      <circle cx="201" cy="407" r="6" fill="#24473e"/><circle cx="251" cy="407" r="6" fill="#24473e"/>
    </g>
  </svg>
}

export default function Login({ onLogin }) {
  const [username,setUsername]=useState('')
  const [password,setPassword]=useState('')
  const [error,setError]=useState('')
  const [isSubmitting,setIsSubmitting]=useState(false)

  const [shake,setShake]=useState(0)
  const [ready,setReady]=useState(false)
  const [videoFailed,setVideoFailed]=useState(false)
  const videoRef=useRef(null)
  useEffect(()=>{
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){setReady(true);return}
    const timeout=window.setTimeout(()=>setReady(true),6500)
    return ()=>window.clearTimeout(timeout)
  },[])
  function finishIntro(){setReady(true);videoRef.current?.pause()}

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


  return <main className={`wp-login arrival-login cinema-login ${ready ? "intro-ready" : ""} ${videoFailed ? "video-fallback" : ""}`}>
    <section className="arrival-scene" aria-label="Bienvenue">
      {videoFailed ? <Arrival/> : <video ref={videoRef} className="cinema-video" src={import.meta.env.BASE_URL + 'media/welcome-intro.mp4'} autoPlay muted playsInline preload="auto" onEnded={finishIntro} onError={()=>{setVideoFailed(true);setReady(true)}} onTimeUpdate={e=>{if(e.currentTarget.currentTime>=3.8)setReady(true)}}/>}
      {!ready && <button type="button" className="cinema-skip" onClick={finishIntro}>Passer l’introduction →</button>}
      <div className="arrival-caption"><h1>Tout commence <em>ici.</em></h1></div>
    </section>
    <section className="arrival-panel" aria-label="Connexion">
      <div className="arrival-reveal">
        <div className="arrival-open-case" aria-hidden="true"><div/><span/></div>
      <form onFocus={()=>setReady(true)} className={`wp-form ${shake ? (shake%2?'shake-a':'shake-b'):''}`} onSubmit={submit}>
        <div className="wp-form-brand"><BrandLogo/></div>
        <h2>Bienvenue.</h2>
        <p className="wp-intro">Connectez-vous pour continuer.</p>
        <label htmlFor="wp-user">Nom d’utilisateur</label>
        <input id="wp-user" value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" required placeholder="Votre identifiant"/>
        <label htmlFor="wp-password">Mot de passe</label>
        <PasswordInput id="wp-password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required/>
        {error && <p className="wp-error" role="alert">{error}</p>}
        <button className="wp-submit" type="submit" disabled={isSubmitting}>{isSubmitting?'Connexion…':'Se connecter'}<span aria-hidden="true">↗</span></button>
      </form>
      </div>
    </section>
  </main>
}
