import { useState } from 'react'
import { readJsonResponse } from '../../api'
import BrandLogo from '../BrandLogo/BrandLogo'
import PasswordInput from './PasswordInput'
import './Login.css'
import './PasswordInput.css'

export default function Login({onLogin}) {
  const [username,setUsername]=useState('')
  const [password,setPassword]=useState('')
  const [error,setError]=useState('')
  const [isSubmitting,setIsSubmitting]=useState(false)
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



  return <main className="wp-login photo-login">
    <div className="photo-login-scene" aria-hidden="true" style={{backgroundImage: 'url("'+import.meta.env.BASE_URL+'media/welcome-lobby.webp")'}}/>
    <section className="photo-login-panel" aria-label="Connexion">
      <form className={`wp-form ${shake ? (shake%2?'shake-a':'shake-b'):''}`} onSubmit={submit}>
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
    </section>
  </main>
}
