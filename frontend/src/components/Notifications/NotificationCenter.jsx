import { useEffect, useMemo, useRef, useState } from 'react'
import { getApiErrorMessage, readJsonResponse } from '../../api'
import { getSignatureSteps, isStepComplete } from '../creation_fpr/Formulaire/signatureSteps'
import { isHroAccountComplete } from '../creation_fpr/Collaborateurs/hroRequirements'
import { playUiSound } from '../../uiFeedback'
import './NotificationCenter.css'

const roleLabels = {
  demandeur: 'Demandeur',
  finance: 'Finance',
  rh: 'RH',
  dg: 'DG',
  dirop: 'DIROP',
}

function getPendingTasks(fprs, user, collaborators = []) {
  const fprTasks = fprs.flatMap((fpr) => {
    if (!fpr.preparation_rh_complete) {
      return user.role === 'rh'
        ? [{
          id: `${fpr.id}-preparation`,
          action: 'preparation',
          fpr,
          task: 'Compléter la préparation RH',
          context: `${fpr.nom_fpr || fpr.fonction || 'FPR'} · ${fpr.demandeur || 'Demandeur'}`,
        }]
        : []
    }

    if (fpr.signatures_complete) return []

    const steps = getSignatureSteps(fpr)
    const nextStep = steps.find((step) => !isStepComplete(step, fpr))
    const expectedSignature = nextStep?.signatures.find(
      (signature) => signature.role === user.role,
    )
    if (!expectedSignature) return []
    if (
      user.role === 'demandeur'
      && fpr.compte_demandeur_id
      && String(fpr.compte_demandeur_id) !== String(user.id)
    ) {
      return []
    }

    return [{
      id: `${fpr.id}-${user.role}`,
      action: 'signature',
      fpr,
      task: `Validation attendue — ${roleLabels[user.role]}`,
      context: `${fpr.nom_fpr || fpr.fonction || 'FPR'} · ${fpr.demandeur || 'Demandeur'}`,
    }]
  })

  if (user.role !== 'rh') return fprTasks

  const incompleteHrbp = collaborators.filter(
    (collaborator) => !String(collaborator.nom_fpr ?? '').trim()
      || !String(collaborator.date_embauche ?? '').trim(),
  )
  const incompleteHro = collaborators.filter(
    (collaborator) => !isHroAccountComplete(collaborator, fprs),
  )
  const collaboratorTasks = []
  if (incompleteHrbp.length) {
    collaboratorTasks.push({
      id: 'rh-collaborators-hrbp',
      action: 'hrbp',
      destination: 'collaborator',
      task: `Rattachements FPR à compléter (${incompleteHrbp.length})`,
      context: 'Des collaborateurs attendent leur rattachement ou leur date d’embauche.',
    })
  }
  if (incompleteHro.length) {
    collaboratorTasks.push({
      id: 'rh-collaborators-hro',
      action: 'hro',
      destination: 'collaborator',
      task: `Comptes HRO à compléter (${incompleteHro.length})`,
      context: 'Mail Connecteo requis ; login requis pour YAS, OPEN FIELD et MVOLA.',
    })
  }
  return [...fprTasks, ...collaboratorTasks]
}

function NotificationCenter({ user, onOpenPendingTask }) {
  const [registrations,setRegistrations]=useState([])
  useEffect(()=>{
    if(user.role!=="admin")return
    let active=true;let previous=null
    async function refresh(){try{const r=await fetch("/api/auth/users", { cache: "no-store" });if(!r.ok)return;const rows=await readJsonResponse(r);if(!active||!Array.isArray(rows))return;const pending=rows.filter(u=>u.registration_status==="pending");const ids=new Set(pending.map(u=>u.id));if(previous&&pending.some(u=>!previous.has(u.id)))playUiSound();previous=ids;setRegistrations(pending.map(u=>({id:"registration-"+u.id,destination:"administration",task:"Nouveau compte à valider",context:[u.display_name,u.registration_matricule,u.role].filter(Boolean).join(" · ")})))}catch{}}
    refresh();const timer=setInterval(refresh,30000);window.addEventListener("fpr:tasks-changed",refresh);window.addEventListener("focus",refresh);return()=>{active=false;clearInterval(timer);window.removeEventListener("fpr:tasks-changed",refresh);window.removeEventListener("focus",refresh)}
  },[user])
  const [anomalies,setAnomalies]=useState([])
  useEffect(()=>{
    if(!['admin','rh','it','dirop'].includes(user.role)) return
    let active=true
    async function refresh(){
      try{
        const response=await fetch('/api/test-outils', { cache: 'no-store' })
        if(!response.ok) return
        const rows=await readJsonResponse(response)
        if(active && Array.isArray(rows)) setAnomalies(rows.flatMap(c=>[
          ...(c.retour_mail_connecteo?.statut==='Ne fonctionne pas'?[{id:c.id+'-mail',nom:'Mail Connecteo',retour:c.retour_mail_connecteo}]:[]),
          ...c.outils.filter(t=>t.retour?.statut==='Ne fonctionne pas')
        ].map(t=>({id:'it-'+t.id,destination:'it-feedback',collaboratorId:c.id,task:t.nom+' — Ne fonctionne pas',context:[c.matricule,c.prenom,c.nom,t.retour?.commentaire].filter(Boolean).join(' · ')}))))
      }catch{ /* Retry on next refresh. */ }
    }
    refresh()
    const timer=window.setInterval(refresh,30000)
    window.addEventListener('fpr:tasks-changed',refresh)
    return ()=>{active=false;window.clearInterval(timer);window.removeEventListener('fpr:tasks-changed',refresh)}
  },[user])
  const [fprs, setFprs] = useState([])
  const [collaborators, setCollaborators] = useState([])
  const [isOpen, setIsOpen] = useState(false)
  const [loadError, setLoadError] = useState('')
  const pendingTasks = useMemo(
    () => [...registrations,...anomalies,...getPendingTasks(fprs, user, collaborators)],
    [fprs, user, collaborators, anomalies, registrations],
  )
  const [danceVisible,setDanceVisible]=useState(false)
  const danceIds=useRef(new Set())
  useEffect(()=>{const next=new Set(pendingTasks.map(t=>t.id));if([...next].some(id=>!danceIds.current.has(id)))setDanceVisible(true);if(!next.size)setDanceVisible(false);danceIds.current=next},[pendingTasks])
  const previousTaskIds = useRef(null)

  useEffect(() => {
    if(user.role === "it") return
    let active = true
    let requestController

    async function loadPendingTasks() {
      requestController?.abort()
      requestController = new AbortController()
      try {
        const responses = await Promise.all([
          fetch('/api/creation-fpr', { cache: 'no-store', signal: requestController.signal }),
          ...(user.role === 'rh'
            ? [fetch('/api/identification-collaborateur', { cache: 'no-store', signal: requestController.signal })]
            : []),
        ])
        const results = await Promise.all(responses.map(readJsonResponse))
        if (!responses[0].ok) {
          throw new Error(getApiErrorMessage(results[0].detail, 'Impossible de charger les notifications.'))
        }
        if (user.role === 'rh' && !responses[1].ok) {
          throw new Error(getApiErrorMessage(
            results[1].detail,
            'Impossible de charger les tâches de rattachement et HRO.',
          ))
        }
        const result = results[0]
        const collaboratorResult = user.role === 'rh' ? results[1] : []
        if (!Array.isArray(result) || !Array.isArray(collaboratorResult)) {
          throw new Error('Le serveur a renvoyé un format de notifications invalide.')
        }
        if (active) {
          const nextCollaborators = user.role === 'rh' ? collaboratorResult : []
          const taskIds = new Set(
            getPendingTasks(result, user, nextCollaborators).map((task) => task.id),
          )
          if (
            previousTaskIds.current
            && [...taskIds].some((id) => !previousTaskIds.current.has(id))
          ) {
            playUiSound()
          }
          previousTaskIds.current = taskIds
          setFprs(result)
          setCollaborators(nextCollaborators)
          setLoadError('')
        }
      } catch (error) {
        if (active && error.name !== 'AbortError') {
          setLoadError(error instanceof Error ? error.message : 'Le chargement des notifications a échoué.')
        }
      }
    }

    const refresh = () => { void loadPendingTasks() }
    refresh()
    const intervalId = window.setInterval(refresh, 30_000)
    window.addEventListener('focus', refresh)
    window.addEventListener('fpr:tasks-changed', refresh)

    return () => {
      active = false
      window.clearInterval(intervalId)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('fpr:tasks-changed', refresh)
      requestController?.abort()
    }
  }, [user])

  function openPendingTask(task) {
    playUiSound()
    setIsOpen(false)
    if(task.destination==='it-feedback'||task.destination==='administration'){onOpenPendingTask(task);return}
    onOpenPendingTask(task.destination === 'collaborator'
      ? { destination: task.destination, action: task.action }
      : { fprId: task.fpr.id, action: task.action })
  }

  return (
    <div className="notification-center">
      {pendingTasks.length > 0 && !isOpen && danceVisible && <div className="notification-dancer-wrap"><button type="button" className="notification-dancer-close" aria-label="Masquer le danseur" onClick={()=>setDanceVisible(false)}>×</button><svg className="notification-dancer" viewBox="0 0 100 120" aria-hidden="true"><ellipse cx="50" cy="113" rx="30" ry="4" fill="#1f2a44" opacity=".12"/><g className="notification-dancer-body"><g className="notification-dancer-legs" fill="none" stroke="#1f2a44" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round"><path d="M43 76 L28 92 L40 105"/><path d="M57 76 L72 92 L60 105"/></g><path d="M35 45 Q50 39 65 45 L64 78 Q50 84 36 78Z" fill="#527fa8"/><path d="M45 44 L50 64 L55 44" fill="#fff"/><path d="M46 47 L54 47 L50 53Z" fill="#1f2a44"/><g className="notification-dancer-arms" fill="none" strokeLinecap="round" strokeLinejoin="round"><path d="M36 49 L25 62 L57 59 M64 49 L75 62 L43 59" stroke="#527fa8" strokeWidth="9"/><path d="M55 59 L63 59 M45 59 L37 59" stroke="#e9b58f" strokeWidth="8"/></g><circle cx="50" cy="27" r="17" fill="#e9b58f"/><path d="M33 24 Q30 6 49 8 Q68 8 67 23 L58 16 L42 17Z" fill="#1f2a44"/><path d="M35 24 H48 V30 H35Z M52 24 H65 V30 H52Z M48 26 H52" fill="#1f2a44" stroke="#1f2a44" strokeWidth="2"/><path d="M46 35 Q50 39 55 35" fill="none" stroke="#875344" strokeWidth="2" strokeLinecap="round"/></g></svg></div>}
      <button
        type="button"
        className={`notification-center-toggle${pendingTasks.length > 0 ? ' has-pending' : ''}`}
        aria-label={`Notifications, ${pendingTasks.length} action${pendingTasks.length === 1 ? '' : 's'} en attente`}
        aria-expanded={isOpen}
        title="Notifications"
        onClick={() => {
          playUiSound()
          setIsOpen((open) => !open)
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
        
        {pendingTasks.length > 0 && (
          <span className="notification-center-count" aria-live="polite">{pendingTasks.length}</span>
        )}
      </button>

      {isOpen && (
        <section className="notification-center-panel" aria-label="Actions en attente">
          <header>
            <strong>Actions à effectuer</strong>
            <span>{pendingTasks.length}</span>
          </header>
          {loadError && <p className="notification-center-error" role="alert">{loadError}</p>}
          {pendingTasks.length ? (
            <ul>
              {pendingTasks.map((task) => (
                <li key={task.id}>
                  <button
                    type="button"
                    aria-label={`Suivant : ${task.task}`}
                    onClick={() => openPendingTask(task)}
                  >
                    <strong>
                      <span>{task.task}</span>
                      <span className="notification-center-next">Suivant&nbsp; →</span>
                    </strong>
                    <span>{task.context}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            !loadError && <p className="notification-center-empty">Aucune action en attente.</p>
          )}
        </section>
      )}
    </div>
  )
}

export default NotificationCenter
