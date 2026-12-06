import { useEffect, useRef, useState } from 'react'
import Collaborateurs from './Collaborateurs/Collaborateurs'
import Formulaire from './Formulaire/Formulaire'
import ListeFpr from './ListeFpr/ListeFpr'
import SuiviRecrutement from './SuiviRecrutement/SuiviRecrutement'
import UserAdministration from './UserAdministration'
import { playUiSound } from '../../uiFeedback'
import './creation_fpr.css'

const formTabs = [
  { id: 'formulaire-nouveau-poste', label: 'Nouveau poste', motif: 'Nouveau poste' },
  { id: 'formulaire-rajout', label: 'Rajout', motif: 'Rajout' },
  { id: 'formulaire-remplacement', label: 'Remplacement', motif: 'Remplacement' },
]

const consultTabs = [
  { id: 'liste', label: 'Liste des FPR' },
  { id: 'recrutement', label: 'Suivi recrutement' },
  { id: 'collaborateurs', label: 'Collaborateurs liés' },
]

function CreationFpr({ user, openPendingTaskRequest = null }) {
  const availableFormTabs = user.role === 'demandeur' ? formTabs : []
  const availableConsultTabs = consultTabs
  const allTabs = [...availableFormTabs, ...availableConsultTabs]
  const activeTabStorageKey = `fpr-active-tab-${user.id}`
  const administrationStorageKey = `fpr-administration-open-${user.id}`
  const selectedFprStorageKey = `fpr-selected-id-${user.id}`
  const isOpeningPendingTask = Boolean(openPendingTaskRequest)
  const defaultTab = isOpeningPendingTask
    ? 'liste'
    : user.role === 'demandeur' ? 'formulaire-nouveau-poste' : 'liste'
  const [activeTab, setActiveTab] = useState(
    () => {
      if (isOpeningPendingTask) return 'liste'
      const savedTab = window.sessionStorage.getItem(activeTabStorageKey)
      return allTabs.some((tab) => tab.id === savedTab) ? savedTab : defaultTab
    },
  )
  const [fprs, setFprs] = useState([])
  const [fonctionOptions, setFonctionOptions] = useState([])
  const [isLoadingFunctions, setIsLoadingFunctions] = useState(false)
  const [functionsError, setFunctionsError] = useState('')
  const [selectedFprId, setSelectedFprId] = useState(
    () => window.sessionStorage.getItem(selectedFprStorageKey) || '',
  )
  const [isLoading, setIsLoading] = useState(false)
  const [listError, setListError] = useState('')
  const [reloadKey, setReloadKey] = useState(isOpeningPendingTask ? 1 : 0)
  const hasLoadedFprs = useRef(false)
  const [showUserAdministration, setShowUserAdministration] = useState(
    () => !isOpeningPendingTask
      && user.role === 'admin'
      && window.sessionStorage.getItem(administrationStorageKey) === 'true',
  )

  useEffect(() => {
    window.sessionStorage.setItem(activeTabStorageKey, activeTab)
  }, [activeTab, activeTabStorageKey])

  useEffect(() => {
    window.sessionStorage.setItem(administrationStorageKey, String(showUserAdministration))
  }, [administrationStorageKey, showUserAdministration])

  useEffect(() => {
    window.sessionStorage.setItem(selectedFprStorageKey, selectedFprId)
  }, [selectedFprId, selectedFprStorageKey])

  useEffect(() => {
    if (activeTab !== 'liste') return undefined

    const refresh = () => setReloadKey((key) => key + 1)
    const intervalId = window.setInterval(refresh, 30_000)
    window.addEventListener('focus', refresh)
    window.addEventListener('fpr:tasks-changed', refresh)

    return () => {
      window.clearInterval(intervalId)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('fpr:tasks-changed', refresh)
    }
  }, [activeTab])

  useEffect(() => {
    if (user.role !== 'demandeur') return undefined

    const controller = new AbortController()
    async function loadFonctions() {
      setIsLoadingFunctions(true)
      setFunctionsError('')
      try {
        const response = await fetch('/api/creation-fpr/fonctions', {
          signal: controller.signal,
        })
        const result = await response.json()
        if (!response.ok) {
          throw new Error(result.detail || 'Impossible de charger le catalogue des fonctions.')
        }
        if (!Array.isArray(result)) {
          throw new Error('Le catalogue des fonctions a renvoyé un format invalide.')
        }
        setFonctionOptions(result)
      } catch (error) {
        if (error.name !== 'AbortError') {
          setFunctionsError(
            error instanceof Error ? error.message : 'Une erreur est survenue.',
          )
        }
      } finally {
        if (!controller.signal.aborted) setIsLoadingFunctions(false)
      }
    }

    loadFonctions()
    return () => controller.abort()
  }, [user.role])

  useEffect(() => {
    const controller = new AbortController()

    async function loadFprs() {
      const showLoading = !hasLoadedFprs.current
      if (showLoading) setIsLoading(true)
      setListError('')

      try {
        const response = await fetch('/api/creation-fpr', {
          signal: controller.signal,
        })
        const result = await response.json()

        if (!response.ok) {
          throw new Error(result.detail || 'Impossible de charger les FPR.')
        }

        setFprs(result)
        hasLoadedFprs.current = true
        setSelectedFprId((currentId) => {
          if (result.some((fpr) => fpr.id === currentId)) return currentId
          return result[0]?.id ?? ''
        })
      } catch (error) {
        if (error.name !== 'AbortError') {
          setListError(
            error instanceof Error ? error.message : 'Une erreur est survenue.',
          )
        }
      } finally {
        if (!controller.signal.aborted && showLoading) setIsLoading(false)
      }
    }

    loadFprs()
    return () => controller.abort()
  }, [reloadKey])

  function handleCreated(createdFpr) {
    setFprs((currentFprs) => [
      createdFpr,
      ...currentFprs.filter((fpr) => fpr.id !== createdFpr.id),
    ])
    setSelectedFprId(createdFpr.id)
    setActiveTab('liste')
  }

  function handleFprUpdated(updatedFpr) {
    setFprs((currentFprs) => currentFprs.map((fpr) =>
      fpr.id === updatedFpr.id ? updatedFpr : fpr,
    ))
  }

  function selectTab(tabId, { focus = false } = {}) {
    if (tabId !== activeTab) playUiSound()
    if (tabId === 'liste' && tabId !== activeTab) {
      setReloadKey((key) => key + 1)
    }
    setActiveTab(tabId)
    if (focus) {
      window.requestAnimationFrame(() =>
        document.getElementById(`creation-fpr-tab-${tabId}`)?.focus(),
      )
    }
  }

  // Navigation clavier WAI-ARIA : ← → Début Fin
  function handleNavKeyDown(event) {
    const index = allTabs.findIndex((tab) => tab.id === activeTab)
    let next = -1
    if (event.key === 'ArrowRight') next = (index + 1) % allTabs.length
    else if (event.key === 'ArrowLeft') next = (index - 1 + allTabs.length) % allTabs.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = allTabs.length - 1
    if (next === -1) return
    event.preventDefault()
    selectTab(allTabs[next].id, { focus: true })
  }

  function renderTab(tab, className) {
    const isActive = activeTab === tab.id
    return (
      <button
        key={tab.id}
        id={`creation-fpr-tab-${tab.id}`}
        type="button"
        role="tab"
        aria-selected={isActive}
        aria-controls={`creation-fpr-panel-${tab.id}`}
        tabIndex={isActive ? 0 : -1}
        className={`creation-fpr-tab ${className}${isActive ? ' active' : ''}`}
        onClick={() => selectTab(tab.id)}
      >
        {tab.label}
        {tab.id === 'liste' && <span className="tab-count">{fprs.length}</span>}
      </button>
    )
  }

  return (
    <main className="creation-fpr-page">
      <div className="creation-fpr-top-accent" />
      <section className="creation-fpr-workspace">
        <div className="workspace-sticky-header">
          <header className="creation-fpr-header workspace-page-heading">
            <div>
              <span className="creation-fpr-eyebrow">Espace FPR / Gestion</span>
              <h1>Création FPR</h1>
              <p>Créez et consultez les demandes, puis suivez leur évolution.</p>
            </div>
            <div className="creation-fpr-account">
              <div>
                <strong>{user.display_name}</strong>
                <span>{user.role === 'admin' ? 'Administrateur' : user.role.toUpperCase()}</span>
              </div>
              {user.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => {
                    playUiSound()
                    setShowUserAdministration((shown) => !shown)
                  }}
                >
                  {showUserAdministration ? 'Retour aux FPR' : 'Administration'}
                </button>
              )}
            </div>
          </header>

          {!showUserAdministration && (
            <>
          <div className="fpr-count-badge">
            <span>{fprs.length}</span>
            <small>FPR enregistrées</small>
          </div>
          <nav
            className={
              availableFormTabs.length === 0
                ? 'creation-fpr-nav creation-fpr-nav--consult-only'
                : 'creation-fpr-nav'
            }
            aria-label="Sections FPR"
            role="tablist"
            onKeyDown={handleNavKeyDown}
          >
            {availableFormTabs.length > 0 && (
              <>
                <div className="nav-group" role="presentation">
                  <span className="nav-group-label">Nouvelle demande</span>
                  <div className="nav-group-tabs" role="presentation">
                    {availableFormTabs.map((tab) => renderTab(tab, 'creation-fpr-tab--form'))}
                  </div>
                </div>
                <span className="nav-divider" aria-hidden="true" />
              </>
            )}
            <div className="nav-group nav-group--consult" role="presentation">
              <span className="nav-group-label">Consultation</span>
              <div className="nav-group-tabs" role="presentation">
                {availableConsultTabs.map((tab) => renderTab(tab, 'creation-fpr-tab--consult'))}
              </div>
            </div>
          </nav>
            </>
          )}
        </div>

        {showUserAdministration && (
          <UserAdministration onClose={() => setShowUserAdministration(false)} />
        )}

        <div
          className="creation-fpr-panel"
          id={`creation-fpr-panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`creation-fpr-tab-${activeTab}`}
          hidden={showUserAdministration}
        >
          {availableFormTabs.map((tab) => (
            <div key={tab.id} hidden={activeTab !== tab.id}>
              <Formulaire
                onCreated={handleCreated}
                motifDemande={tab.motif}
                fonctionOptions={fonctionOptions}
                isLoadingFunctions={isLoadingFunctions}
                functionsError={functionsError}
              />
            </div>
          ))}
          {activeTab === 'liste' && (
            <ListeFpr
              fprs={fprs}
              user={user}
              isLoading={isLoading}
              error={listError}
              onRefresh={() => setReloadKey((key) => key + 1)}
              onRetry={() => setReloadKey((key) => key + 1)}
              onFprUpdated={handleFprUpdated}
              openPendingTaskRequest={openPendingTaskRequest}
            />
          )}
          {activeTab === 'recrutement' && (
            <SuiviRecrutement
              fprs={fprs}
              selectedFprId={selectedFprId}
              onSelectFpr={setSelectedFprId}
              isLoading={isLoading}
              error={listError}
              onRetry={() => setReloadKey((key) => key + 1)}
            />
          )}
          {activeTab === 'collaborateurs' && (
            <Collaborateurs
              fprs={fprs}
              selectedFprId={selectedFprId}
              onSelectFpr={setSelectedFprId}
              isLoading={isLoading}
              error={listError}
              onRetry={() => setReloadKey((key) => key + 1)}
              user={user}
            />
          )}
        </div>
      </section>
    </main>
  )
}

export default CreationFpr