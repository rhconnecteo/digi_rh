import { useEffect, useState } from 'react'
import FprSelection from '../FprSelection/FprSelection'
import './SuiviRecrutement.css'

const channels = [
  { label: 'Facebook', enabled: 'facebook', count: 'nombre_f', planned: 'entretien_prevu_f', done: 'entretien_realise_f' },
  { label: 'LinkedIn', enabled: 'linkedin', count: 'nombre_l', planned: 'entretien_prevu_l', done: 'entretien_realise_l' },
  { label: 'Success Corner', enabled: 'success_corner', count: 'nombre_sc', planned: 'entretien_prevu_sc', done: 'entretien_realise_sc' },
  { label: 'Interne', enabled: 'interne', count: 'nombre_i', planned: 'entretien_prevu_i', done: 'entretien_realise_i' },
  { label: 'Speed Recruiting', enabled: 'speed_recruting', count: 'nombre_sr', planned: 'entretien_prevu_sr', done: 'entretien_realise_sr' },
  { label: 'Centre de formation', enabled: 'centre_formation', count: 'nombre_cf', planned: 'entretien_prevu_cf', done: 'entretien_realise_cf' },
]

function SuiviRecrutement({ fprs, selectedFprId, onSelectFpr, isLoading: isLoadingFprs, error: fprError, onRetry: onRetryFprs }) {
  const selectedFpr = fprs.find((fpr) => fpr.id === selectedFprId)
  const [processes, setProcesses] = useState([])
  const [isLoadingProcesses, setIsLoadingProcesses] = useState(true)
  const [processError, setProcessError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function loadRecruitmentProcesses() {
      setIsLoadingProcesses(true)
      setProcessError('')

      try {
        const response = await fetch('/api/recrutement', {
          signal: controller.signal,
        })
        const result = await response.json()

        if (!response.ok) {
          throw new Error(result.detail || 'Impossible de charger le suivi recrutement.')
        }

        setProcesses(result)
      } catch (error) {
        if (error.name !== 'AbortError') {
          setProcessError(
            error instanceof Error ? error.message : 'Une erreur est survenue.',
          )
        }
      } finally {
        if (!controller.signal.aborted) setIsLoadingProcesses(false)
      }
    }

    loadRecruitmentProcesses()
    return () => controller.abort()
  }, [reloadKey])

  const process = processes.find((item) => item.nom_fpr === selectedFpr?.nom_fpr)
  const totalCv = process
    ? process.total_cv ?? channels.reduce(
      (total, channel) => total + (process[channel.enabled] ? process[channel.count] || 0 : 0),
      0,
    )
    : 0
  const plannedInterviews = process
    ? channels.reduce(
      (total, channel) =>
        total + (process[channel.enabled] ? process[channel.planned] || 0 : 0),
      0,
    )
    : 0
  const completedInterviews = process
    ? channels.reduce(
      (total, channel) =>
        total + (process[channel.enabled] ? process[channel.done] || 0 : 0),
      0,
    )
    : 0

  return (
    <section className="recruitment-section">
      <div className="recruitment-heading">
        <div>
          <h2>Suivi du recrutement</h2>
          <p>Consultez les candidatures et les entretiens de chaque FPR.</p>
        </div>
        <button
          className="creation-recruitment-refresh"
          type="button"
          onClick={() => setReloadKey((key) => key + 1)}
          disabled={isLoadingProcesses}
        >
          ↻ Actualiser
        </button>
      </div>

      <FprSelection
        fprs={fprs}
        selectedFprId={selectedFprId}
        onSelectFpr={onSelectFpr}
        isLoading={isLoadingFprs}
        error={fprError}
        onRetry={onRetryFprs}
      />

      {processError && (
        <div className="recruitment-data-error" role="alert">
          <span>{processError}</span>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Réessayer
          </button>
        </div>
      )}

      {selectedFpr ? (
        <>
          <div className="recruitment-context">
            <span className="context-mark" aria-hidden="true">↗</span>
            <div>
              <small>Recrutement associé à</small>
              <strong>{selectedFpr.nom_fpr}</strong>
              <span>{selectedFpr.fonction || 'Fonction à préciser'} · {selectedFpr.pole || 'Pôle à préciser'}</span>
            </div>
          </div>

          {isLoadingProcesses ? (
            <div className="recruitment-empty">Chargement des données de recrutement…</div>
          ) : process ? (
            <>
              <div className="recruitment-metrics">
                <article className="recruitment-metric">
                  <span className="metric-icon" aria-hidden="true">▤</span>
                  <div>
                    <small>CV reçus</small>
                    <strong>{totalCv}</strong>
                    <span>Tous les canaux</span>
                  </div>
                </article>
                <article className="recruitment-metric">
                  <span className="metric-icon" aria-hidden="true">▦</span>
                  <div>
                    <small>Entretiens prévus</small>
                    <strong>{plannedInterviews}</strong>
                    <span>Tous les canaux</span>
                  </div>
                </article>
                <article className="recruitment-metric">
                  <span className="metric-icon" aria-hidden="true">✓</span>
                  <div>
                    <small>Entretiens réalisés</small>
                    <strong>{completedInterviews}</strong>
                    <span>Tous les canaux</span>
                  </div>
                </article>
              </div>

              <div className="recruitment-source-list">
                <div className="recruitment-source-heading">
                  <h3>CV par canal</h3>
                  <span>{process.statut_recrutement}</span>
                </div>
                <div className="recruitment-source-grid">
                  {channels.filter((channel) => process[channel.enabled]).map((channel) => (
                    <div className="recruitment-source-item" key={channel.enabled}>
                      <span>{channel.label}</span>
                      <strong>{process[channel.count] ?? 0}</strong>
                    </div>
                  ))}
                  {!channels.some((channel) => process[channel.enabled]) && (
                    <p className="recruitment-no-sources">Aucun canal de recrutement n’est activé.</p>
                  )}
                </div>
              </div>

              {process.commentaires && (
                <div className="recruitment-saved-comments">
                  <strong>Commentaires</strong>
                  <p>{process.commentaires}</p>
                </div>
              )}
            </>
          ) : (
            <div className="recruitment-empty">
              Aucun suivi enregistré pour cette FPR. Les CV apparaîtront ici après
              l’enregistrement du suivi dans le menu Recrutement.
            </div>
          )}
        </>
      ) : (
        <div className="recruitment-empty">
          {isLoadingFprs ? 'Chargement de la liste des FPR…' : 'Créez d’abord une FPR pour consulter son suivi de recrutement.'}
        </div>
      )}
    </section>
  )
}

export default SuiviRecrutement
