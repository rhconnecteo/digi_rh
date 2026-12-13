import { useCallback, useEffect, useRef, useState } from 'react'
import { useSessionState } from './useSessionState'
import Vision360 from './components/Vision360/Vision360'
import Sidebar from './components/Sidebar/Sidebar'
import WelcomePage from './components/WelcomePage/WelcomePage'
import CreationFpr from './components/creation_fpr/creation_fpr'
import IdentificationCollaborateur from './components/creation_fpr/Collaborateurs/Collaborateurs'
import Recrutement from './components/Recrutement/Recrutement'
import LoginPage from './components/Auth/LoginPage.jsx'
import ProfileSettings from './components/Auth/ProfileSettings'
import NotificationCenter from './components/Notifications/NotificationCenter'
import OutilsIT from './components/OutilsIT/OutilsIT'
import TestOutilRetour from './components/TestOutilRetour/TestOutilRetour'
import { readJsonResponse } from './api'
import { enableUiSound, playUiSound } from './uiFeedback'
import SuiviPeriodes from './components/SuiviPeriodes'
import SuiviFormation from './components/SuiviFormation'
import Sante from './components/Sante'
import AuditJournal from './components/AuditJournal'
import './App.css'

const appItems = [
  'Création FPR',
  'Recrutement',
  'Collaborateur',
  'Création Outils',
  "Test d'outil et retour",
  'Suivi PE / PP',
  'Formation',
  'Santé',
  'Vision 360°',
]
const ACTIVE_ITEM_KEY = 'welcome-plus-active-item'

function getAllowedAppItems(role) {
  if (role === 'admin') return [...appItems, 'Audit']
  if (role === 'hse') return ['Santé', 'Vision 360°']
  if (role === 'formateur') return ['Formation', 'Vision 360°']
  if (role === 'manager') return ["Test d'outil et retour", 'Vision 360°']
  if (role === 'collaborateur') return ['Collaborateur', 'Vision 360°']
  if (role === 'it') return ['Création Outils', 'Vision 360°']
  const items = ['rh', 'hrbp'].includes(role)
    ? appItems.filter(item => item !== "Test d'outil et retour")
    : appItems.filter((item) => item !== 'Santé' && item !== 'Formation' && item !== 'Suivi PE / PP' && item !== 'Collaborateur' && item !== "Test d'outil et retour")
  return role === 'admin'
    ? items
    : items.filter((item) => item !== 'Création Outils')
}

function App() {
  const [activeItem, setActiveItem] = useState(() => {
    let savedItem
    try {
      savedItem = window.sessionStorage.getItem(ACTIVE_ITEM_KEY) || window.sessionStorage.getItem('fpr-active-item')
    } catch {
      savedItem = null
    }
    return [...appItems,'Audit'].includes(savedItem) ? savedItem : 'Création FPR'
  })
  const [user, setUser] = useState(null)
  const [sessionError, setSessionError] = useState('')
  const [adminRequest,setAdminRequest]=useState(0)
  const [profileAdmin,setProfileAdmin]=useSessionState('profile-admin',false)
  const [isProfileOpen, setIsProfileOpen] = useSessionState('profile-open', false)
  const [isCheckingSession, setIsCheckingSession] = useState(true)
  const [feedbackCollaboratorId,setFeedbackCollaboratorId]=useState("")
  const [pendingFprTaskRequest, setPendingFprTaskRequest] = useState(null)
  const [pendingCollaboratorTaskRequest, setPendingCollaboratorTaskRequest] = useState(null)
  const pendingTaskRequestSequence = useRef(0)
  const allowedAppItems = user ? getAllowedAppItems(user.role) : appItems
  const visibleActiveItem = allowedAppItems.includes(activeItem)
    ? activeItem
    : allowedAppItems[0]

  const loadSession = useCallback(async () => {
    setIsCheckingSession(true)
    setSessionError('')
    try {
      const response = await fetch('/api/auth/me', {cache:'no-store'})
      if (response.status === 401) {
        setUser(null)
        return
      }
      const result = await readJsonResponse(response)
      if (!response.ok) throw new Error(result.detail || 'La session n’a pas pu être vérifiée.')
      setUser(result)
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'Une erreur inattendue s’est produite.')
    } finally {
      setIsCheckingSession(false)
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(loadSession)
  }, [loadSession])

  useEffect(() => {
    try {
      window.sessionStorage.setItem(ACTIVE_ITEM_KEY, activeItem)
    } catch {
      // La navigation reste utilisable si le stockage est bloqué.
    }
  }, [activeItem])

  useEffect(() => {
    const activateAudio = () => enableUiSound()
    window.addEventListener('pointerdown', activateAudio, { once: true })
    window.addEventListener('keydown', activateAudio, { once: true })
    return () => {
      window.removeEventListener('pointerdown', activateAudio)
      window.removeEventListener('keydown', activateAudio)
    }
  }, [])

  function selectAppItem(item) {
    if (!allowedAppItems.includes(item)) return
    if (item !== activeItem) playUiSound()
    if (item !== 'Création FPR') setPendingFprTaskRequest(null)
    if (item !== 'Collaborateur') setPendingCollaboratorTaskRequest(null)
    setActiveItem(item)
  }

  function openPendingTask(taskRequest) {
    if(taskRequest.destination==="administration"&&user.role==="admin"){setAdminRequest(n=>n+1);setProfileAdmin(true);setIsProfileOpen(true);return}
    if(taskRequest.destination==="it-feedback"){setFeedbackCollaboratorId(taskRequest.collaboratorId);setActiveItem("Test d\u0027outil et retour");return}
    if (taskRequest.destination === 'collaborator') {
      setPendingFprTaskRequest(null)
      pendingTaskRequestSequence.current += 1
      setPendingCollaboratorTaskRequest({
        ...taskRequest,
        requestId: pendingTaskRequestSequence.current,
      })
      setActiveItem('Collaborateur')
      return
    }

    setPendingCollaboratorTaskRequest(null)
    setActiveItem('Création FPR')
    pendingTaskRequestSequence.current += 1
    setPendingFprTaskRequest({
      ...taskRequest,
      requestId: pendingTaskRequestSequence.current,
    })
  }

  async function logout() {
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' })
      if (!response.ok) {
        const result = await readJsonResponse(response)
        setSessionError(result.detail || 'La déconnexion a échoué.')
        return
      }
      setUser(null)
      try { Object.keys(sessionStorage).filter(k=>k.startsWith('welcome-nav:')).forEach(k=>sessionStorage.removeItem(k)) } catch {}
      setProfileAdmin(false)
      setActiveItem('Création FPR')
      setIsProfileOpen(false)
      setPendingFprTaskRequest(null)
      setPendingCollaboratorTaskRequest(null)
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'La déconnexion a échoué.')
    }
  }

  if (isCheckingSession && !user) {
    return (
      <main className="welcome-session-start" role="status" aria-label="Chargement"><span aria-hidden="true" /></main>
    )
  }

  if (!user) {
    return (
      <>
        {sessionError && (
          <div className="fpr-session-error" role="alert">
            <span>{sessionError}</span>
            <button
              type="button"
              onClick={() => {
                setSessionError('')
                loadSession()
              }}
            >
              Réessayer
            </button>
          </div>
        )}
        <LoginPage
          onLogin={(loggedInUser) => {
            setUser(loggedInUser)
            const userItems = getAllowedAppItems(loggedInUser.role)
            if (!userItems.includes(activeItem)) setActiveItem(userItems[0])
            setSessionError('')
            setIsProfileOpen(false)
          }}
        />
      </>
    )
  }

  return (
    <div className="app-shell">
      {sessionError && (
        <div className="fpr-session-error" role="alert">
          <span>{sessionError}</span>
          <button type="button" onClick={() => setSessionError('')}>Fermer</button>
        </div>
      )}
      {!['collaborateur','manager','formateur','hse'].includes(user.role) && (
        <NotificationCenter user={user} onOpenPendingTask={openPendingTask} />
      )}
      <Sidebar
        activeItem={visibleActiveItem}
        visibleItems={allowedAppItems}
        onSelect={selectAppItem}
        user={user}
        onOpenProfile={() => {
          playUiSound()
          setIsProfileOpen(true)
        }}
      />
      {isProfileOpen && (
        <ProfileSettings
          key={adminRequest}
          initialAdministration={profileAdmin}
          onAdministrationChange={setProfileAdmin}
          user={user}
          onLogout={logout}
          onClose={() => {setIsProfileOpen(false);setAdminRequest(0);setProfileAdmin(false)}}
          onSaved={(updatedUser) => {
            setUser(updatedUser)
            setIsProfileOpen(false)
            setSessionError('')
          }}
        />
      )}
      {visibleActiveItem === 'Audit' && user.role === 'admin' ? (
        <main className="audit-workspace"><AuditJournal /></main>
      ) : visibleActiveItem === 'Création FPR' ? (
        <CreationFpr
          key={pendingFprTaskRequest?.requestId ?? 'default'}
          user={user}
          openPendingTaskRequest={pendingFprTaskRequest}
        />
      ) : visibleActiveItem === 'Recrutement' ? (
        <Recrutement user={user} />
      ) : visibleActiveItem === 'Collaborateur' ? (
        <IdentificationCollaborateur
          key={pendingCollaboratorTaskRequest?.requestId ?? 'default'}
          user={user}
          pendingTaskRequest={pendingCollaboratorTaskRequest}
        />
      ) : visibleActiveItem === 'Santé' ? (
        <Sante />
      ) : visibleActiveItem === 'Formation' ? (
        <SuiviFormation user={user} />
      ) : visibleActiveItem === 'Suivi PE / PP' ? (
        <SuiviPeriodes />
      ) : visibleActiveItem === 'Vision 360°' ? (
        <Vision360 />
      ) : visibleActiveItem === 'Création Outils' ? (
        <OutilsIT />
      ) : visibleActiveItem === "Test d'outil et retour" ? (
        <TestOutilRetour requestedCollaboratorId={feedbackCollaboratorId} onRequestHandled={()=>setFeedbackCollaboratorId("")} />
      ) : (
        <WelcomePage activeItem={visibleActiveItem} />
      )}
    </div>
  )
}

export default App
