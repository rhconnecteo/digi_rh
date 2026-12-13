import { useSessionState } from '../../useSessionState'
import { useEffect, useMemo, useState } from 'react'
import DashboardRecrutement from './DashboardRecrutement/DashboardRecrutement'
import { playSuccessSound } from '../../uiFeedback'
import './Recrutement.css'

const channels = [
  { id: 'facebook', label: 'Facebook', count: 'nombre_f', planned: 'entretien_prevu_f', done: 'entretien_realise_f' },
  { id: 'linkedin', label: 'LinkedIn', count: 'nombre_l', planned: 'entretien_prevu_l', done: 'entretien_realise_l' },
  { id: 'success_corner', label: 'Success Corner', count: 'nombre_sc', planned: 'entretien_prevu_sc', done: 'entretien_realise_sc' },
  { id: 'interne', label: 'Interne', count: 'nombre_i', planned: 'entretien_prevu_i', done: 'entretien_realise_i' },
  { id: 'speed_recruting', label: 'Speed Recruiting', count: 'nombre_sr', planned: 'entretien_prevu_sr', done: 'entretien_realise_sr' },
  { id: 'centre_formation', label: 'Centre de formation', count: 'nombre_cf', planned: 'entretien_prevu_cf', done: 'entretien_realise_cf' },
]

const phasingOptions = [
  'Réception des CV',
  'Présélection',
  'Entretiens',
  'Validation',
  'Embauche',
]

function emptyRecruitment(nomFpr) {
  return {
    nom_fpr: nomFpr,
    duree_reel: '',
    facebook: false,
    nombre_f: '',
    entretien_prevu_f: '',
    entretien_realise_f: '',
    linkedin: false,
    nombre_l: '',
    entretien_prevu_l: '',
    entretien_realise_l: '',
    success_corner: false,
    nombre_sc: '',
    entretien_prevu_sc: '',
    entretien_realise_sc: '',
    interne: false,
    nombre_i: '',
    entretien_prevu_i: '',
    entretien_realise_i: '',
    speed_recruting: false,
    nombre_sr: '',
    entretien_prevu_sr: '',
    entretien_realise_sr: '',
    centre_formation: false,
    nombre_cf: '',
    entretien_prevu_cf: '',
    entretien_realise_cf: '',
    annuler: false,
    commentaire_annulation: '',
    phasing: '',
    date_cloture: '',
    commentaires: '',
  }
}

function fromRecruitment(process, nomFpr) {
  if (!process) return emptyRecruitment(nomFpr)

  const form = emptyRecruitment(nomFpr)
  for (const field of Object.keys(form)) {
    if (process[field] !== null && process[field] !== undefined) {
      form[field] = process[field]
    }
  }
  for (const field of ['duree_reel', ...channels.flatMap((channel) => [
    channel.count,
    channel.planned,
    channel.done,
  ])]) {
    form[field] = process[field] ?? ''
  }
  return form
}

function dateAfterCalendarDays(dateValue, durationValue) {
  if (!dateValue || durationValue === '') return ''
  const duration = Number(durationValue)
  if (!Number.isSafeInteger(duration) || duration < 0) return ''

  const [year, month, day] = dateValue.split('-').map(Number)
  const deadline = new Date(year, month - 1, day)
  deadline.setDate(deadline.getDate() + duration)
  if (Number.isNaN(deadline.getTime()) || deadline.getFullYear() > 9999) return ''

  return [
    deadline.getFullYear(),
    String(deadline.getMonth() + 1).padStart(2, '0'),
    String(deadline.getDate()).padStart(2, '0'),
  ].join('-')
}

function formatDate(value) {
  if (!value) return '—'
  return new Date(`${value}T00:00:00`).toLocaleDateString('fr-FR')
}

function RecruitmentForm({ fpr, process, onSaved, user }) {
  const [form, setForm] = useState(() => fromRecruitment(process, fpr.nom_fpr))
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const deadlinePreview = dateAfterCalendarDays(fpr.date_demande, form.duree_reel)
  const isHiring = form.phasing.toLocaleLowerCase('fr-FR') === 'embauche'
  const isCancelled = form.annuler
  const isClosed = process?.statut_recrutement === 'Clôturé'
  const canEdit = ['rh', 'hrbp'].includes(user?.role)

  function handleChange(event) {
    const { name, value, checked, type } = event.target
    if (type === 'checkbox' && channels.some((channel) => channel.id === name) && !checked) {
      const channel = channels.find((item) => item.id === name)
      setForm((current) => ({
        ...current,
        [name]: false,
        [channel.count]: '',
        [channel.planned]: '',
        [channel.done]: '',
      }))
    } else {
      setForm((current) => ({
        ...current,
        [name]: type === 'checkbox' ? checked : value,
      }))
    }
    setError('')
    setSuccess('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (isClosed || !canEdit) return
    setIsSaving(true)
    setError('')
    setSuccess('')

    const payload = {
      ...form,
      duree_reel: form.duree_reel === '' ? null : Number(form.duree_reel),
      date_cloture: isHiring ? form.date_cloture : null,
      ...Object.fromEntries(
        channels.flatMap((channel) => {
          if (!form[channel.id]) {
            return [
              [channel.count, null],
              [channel.planned, null],
              [channel.done, null],
            ]
          }
          return [channel.count, channel.planned, channel.done].map((field) => [
            field,
            form[field] === '' ? null : Number(form[field]),
          ])
        }),
      ),
    }

    try {
      const response = await fetch('/api/recrutement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const result = await response.json()
      if (!response.ok) {
        const detail = Array.isArray(result.detail)
          ? result.detail.map((item) => item.msg).join(' ')
          : result.detail
        throw new Error(detail || 'L’enregistrement du suivi a échoué.')
      }

      playSuccessSound()
      onSaved(result)
      setSuccess('Le suivi de recrutement a été enregistré.')
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Une erreur est survenue.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <form className="recruitment-form" onSubmit={handleSubmit}>
      <div className="recruitment-fpr-info">
        <div className="recruitment-info-heading">
          <span className="recruitment-info-symbol" aria-hidden="true">◈</span>
          <div>
            <small>Informations de la FPR sélectionnée</small>
            <h2>{fpr.nom_fpr}</h2>
          </div>
        </div>
        <dl className="recruitment-fpr-details">
          <div><dt>Demandeur</dt><dd>{fpr.demandeur || '—'}</dd></div>
          <div><dt>Date de demande</dt><dd>{formatDate(fpr.date_demande)}</dd></div>
          <div><dt>Date d'embauche prévue</dt><dd>{formatDate(fpr.date_embauche)}</dd></div>
          <div><dt>Pôle</dt><dd>{fpr.pole || '—'}</dd></div>
          <div><dt>Fonction</dt><dd>{fpr.fonction || '—'}</dd></div>
          <div><dt>Statut FPR</dt><dd>{fpr.statut || '—'}</dd></div>
          <div><dt>Niveau</dt><dd>{fpr.niveau || '—'}</dd></div>
          <div><dt>Nombre à recruter</dt><dd>{fpr.nombre_a_recruter ?? '—'}</dd></div>
          <div><dt>Type de recrutement</dt><dd>{fpr.type_de_recrutement || '—'}</dd></div>
          <div className="recruitment-detail-wide"><dt>Raison du recrutement</dt><dd>{fpr.raison_recrutement || '—'}</dd></div>
        </dl>
      </div>

      <div className="recruitment-form-section-heading">
        <div>
          <h2>Suivi du processus</h2>
          <p>{isClosed || !canEdit ? 'Ce recrutement est consultable en lecture seule.' : 'Renseignez la durée réelle, les canaux utilisés et l’avancement.'}</p>
        </div>
        <span className={`recruitment-status-chip ${isCancelled ? 'is-cancelled' : isHiring ? 'is-closed' : 'is-active'}`}>
          {isCancelled ? 'Annulé' : isHiring ? 'Clôturé' : 'En cours'}
        </span>
      </div>

      {isClosed && (
        <div className="recruitment-readonly-notice" role="status">
          Le recrutement est clôturé : les informations restent visibles, mais ne peuvent plus être modifiées.
        </div>
      )}
      {!canEdit && !isClosed && (
        <div className="recruitment-readonly-notice" role="status">
          Seul le RH peut modifier le suivi du recrutement.
        </div>
      )}

      <fieldset className="recruitment-editable-fields" disabled={isClosed || !canEdit}>
        <div className="recruitment-timing-fields">
          <label className="recruitment-field">
            <span>Durée réelle (jours calendaires)</span>
            <input name="duree_reel" type="number" min="0" step="1" value={form.duree_reel} onChange={handleChange} />
          </label>
          <label className="recruitment-field">
            <span>Date deadline</span>
            <input type="date" value={deadlinePreview} readOnly />
          </label>
          <label className="recruitment-field">
            <span>Étape du recrutement</span>
            <select name="phasing" value={form.phasing} onChange={handleChange}>
              <option value="">Sélectionner une étape</option>
              {phasingOptions.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
          {isHiring && !isCancelled && (
            <label className="recruitment-field">
              <span>Date de clôture <b>*</b></span>
              <input name="date_cloture" type="date" value={form.date_cloture} onChange={handleChange} required />
            </label>
          )}
        </div>

        <div className="recruitment-channels-heading">
          <div>
            <h3>Canaux de recrutement</h3>
            <p>Activez chaque source pour saisir les CV reçus et les entretiens.</p>
          </div>
        </div>
        <div className="recruitment-channel-grid">
          {channels.map((channel) => (
            <section className={`recruitment-channel-card${form[channel.id] ? ' channel-enabled' : ''}`} key={channel.id}>
              <label className="channel-toggle">
                <input type="checkbox" name={channel.id} checked={form[channel.id]} onChange={handleChange} />
                <span className="channel-check" aria-hidden="true" />
                <strong>{channel.label}</strong>
              </label>
              <div className="channel-numbers">
                <label>
                  <span>CV reçus</span>
                  <input name={channel.count} type="number" min="0" step="1" value={form[channel.count]} onChange={handleChange} disabled={!form[channel.id]} />
                </label>
                <label>
                  <span>Entretiens prévus</span>
                  <input name={channel.planned} type="number" min="0" step="1" value={form[channel.planned]} onChange={handleChange} disabled={!form[channel.id]} />
                </label>
                <label>
                  <span>Entretiens réalisés</span>
                  <input name={channel.done} type="number" min="0" step="1" value={form[channel.done]} onChange={handleChange} disabled={!form[channel.id]} />
                </label>
              </div>
            </section>
          ))}
        </div>

        <section className={`recruitment-cancellation${form.annuler ? ' cancellation-active' : ''}`}>
          <label className="cancellation-toggle">
            <input type="checkbox" name="annuler" checked={form.annuler} onChange={handleChange} />
            <span className="channel-check" aria-hidden="true" />
            <span><strong>Annuler ce recrutement</strong><small>La date d’annulation sera définie automatiquement à aujourd’hui.</small></span>
          </label>
          {form.annuler && (
            <label className="recruitment-field cancellation-comment">
              <span>Commentaire d’annulation <b>*</b></span>
              <textarea name="commentaire_annulation" rows="3" value={form.commentaire_annulation || ''} onChange={handleChange} required />
            </label>
          )}
        </section>

        <label className="recruitment-field recruitment-comments-field">
          <span>Commentaires</span>
          <textarea name="commentaires" rows="3" value={form.commentaires || ''} onChange={handleChange} placeholder="Ajouter un commentaire (facultatif)" />
        </label>

        {error && <p className="recruitment-feedback recruitment-error" role="alert">{error}</p>}
        {success && <p className="recruitment-feedback recruitment-success" role="status">{success}</p>}

        <div className="recruitment-form-actions">
          <span>La deadline est calculée en jours calendaires à partir de la date de demande.</span>
          {!isClosed && canEdit && (
            <button type="submit" disabled={isSaving}>
              {isSaving ? 'Enregistrement…' : process ? 'Enregistrer les modifications' : 'Créer le suivi'}
            </button>
          )}
        </div>
      </fieldset>
    </form>
  )
}

function Recrutement({ user }) {
  const [fprs, setFprs] = useState([])
  const [processes, setProcesses] = useState([])
  const [activeView, setActiveView] = useSessionState('recruitment-tab','dashboard')
  const [selectedName, setSelectedName] = useSessionState('recruitment-selection','')
  const [search, setSearch] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function loadData() {
      setIsLoading(true)
      setError('')
      try {
        const [fprResponse, recruitmentResponse] = await Promise.all([
          fetch('/api/creation-fpr', { signal: controller.signal }),
          fetch('/api/recrutement', { signal: controller.signal }),
        ])
        const [fprResult, recruitmentResult] = await Promise.all([
          fprResponse.json(),
          recruitmentResponse.json(),
        ])
        if (!fprResponse.ok) {
          throw new Error(fprResult.detail || 'Impossible de charger les FPR.')
        }
        if (!recruitmentResponse.ok) {
          throw new Error(recruitmentResult.detail || 'Impossible de charger les recrutements.')
        }

        setFprs(fprResult.filter(fpr => fpr.signatures_complete === true && fpr.statut_fpr === 'Validée'))
        setProcesses(recruitmentResult)
        setSelectedName((currentName) =>
          fprResult.some((fpr) => fpr.nom_fpr === currentName)
            ? currentName
            : fprResult[0]?.nom_fpr ?? '',
        )
      } catch (loadError) {
        if (loadError.name !== 'AbortError') {
          setError(loadError instanceof Error ? loadError.message : 'Une erreur est survenue.')
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }

    loadData()
    return () => controller.abort()
  }, [reloadKey])

  const recruitmentByName = useMemo(
    () => new Map(processes.map((process) => [process.nom_fpr, process])),
    [processes],
  )
  const selectedFpr = fprs.find((fpr) => fpr.nom_fpr === selectedName)
  const filteredFprs = fprs.filter((fpr) =>
    [fpr.nom_fpr, fpr.fonction, fpr.pole, fpr.demandeur]
      .filter(Boolean)
      .some((value) => value.toLocaleLowerCase('fr-FR').includes(search.toLocaleLowerCase('fr-FR').trim())),
  )

  function handleSaved(savedProcess) {
    setProcesses((current) => [
      savedProcess,
      ...current.filter((item) => item.nom_fpr !== savedProcess.nom_fpr),
    ])
  }

  return (
    <main className="recruitment-page">
      <div className="recruitment-top-accent" />
      <div className="recruitment-workspace">
        <div className="workspace-sticky-header">
          <header className="recruitment-page-header workspace-page-heading">
            <div>
              <h1>Recrutement</h1>
              <p>Suivez l’avancement, les candidatures et les entretiens pour chaque FPR.</p>
            </div>
            <div className="recruitment-total-badge">
              <strong>{fprs.length}</strong>
              <span>FPR enregistrées</span>
            </div>
          </header>

          <nav className="recruitment-view-nav workspace-section-nav" aria-label="Navigation du recrutement">
          <button
            type="button"
            className={`workspace-section-tab${activeView === 'dashboard' ? ' active' : ''}`}
            onClick={() => setActiveView('dashboard')}
            aria-current={activeView === 'dashboard' ? 'page' : undefined}
          >
            <span aria-hidden="true">▦</span> Dashboard
          </button>
          <button
            type="button"
            className={`workspace-section-tab${activeView === 'detail' ? ' active' : ''}`}
            onClick={() => setActiveView('detail')}
            aria-current={activeView === 'detail' ? 'page' : undefined}
          >
            <span aria-hidden="true">☷</span> Détail
          </button>
          </nav>
        </div>

        {activeView === 'dashboard' ? (
          <DashboardRecrutement
            fprs={fprs}
            recruitmentByName={recruitmentByName}
            isLoading={isLoading}
            error={error}
            onRetry={() => setReloadKey((key) => key + 1)}
            onOpenDetail={(nomFpr) => {
              setSelectedName(nomFpr)
              setActiveView('detail')
            }}
          />
        ) : (
        <div className="recruitment-columns">
          <section className="recruitment-list-panel">
            <div className="recruitment-list-heading">
              <div>
                <h2>Liste des recrutements</h2>
                <p>Sélectionnez une FPR pour consulter ou mettre à jour son suivi.</p>
              </div>
              <button type="button" className="recruitment-refresh" onClick={() => setReloadKey((key) => key + 1)} disabled={isLoading} aria-label="Actualiser les recrutements">↻</button>
            </div>

            <label className="recruitment-search">
              <span aria-hidden="true">⌕</span>
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher une FPR…" aria-label="Rechercher une FPR" />
            </label>

            {error && (
              <div className="recruitment-load-error" role="alert">
                <span>{error}</span>
                <button type="button" onClick={() => setReloadKey((key) => key + 1)}>Réessayer</button>
              </div>
            )}

            <div className="recruitment-list">
              {isLoading ? (
                <p className="recruitment-list-empty">Chargement des recrutements…</p>
              ) : filteredFprs.length ? (
                filteredFprs.map((fpr) => {
                  const process = recruitmentByName.get(fpr.nom_fpr)
                  const selected = selectedName === fpr.nom_fpr
                  return (
                    <button
                      type="button"
                      className={`recruitment-list-item${selected ? ' selected' : ''}`}
                      key={fpr.id}
                      onClick={() => setSelectedName(fpr.nom_fpr)}
                    >
                      <span className="recruitment-list-item-mark" aria-hidden="true">
                        {fpr.fonction?.slice(0, 1).toLocaleUpperCase('fr-FR') || 'F'}
                      </span>
                      <span className="recruitment-list-item-content">
                        <strong>{fpr.nom_fpr}</strong>
                        <span>{fpr.fonction || 'Fonction à préciser'} · {formatDate(fpr.date_demande)}</span>
                      </span>
                      <span className="recruitment-list-item-stats">
                        <b>{process?.total_cv ?? 0}</b><small>CV</small>
                      </span>
                      <span className={`recruitment-state ${process?.annuler ? 'state-cancelled' : process?.phasing?.toLocaleLowerCase('fr-FR') === 'embauche' ? 'state-closed' : process ? 'state-active' : 'state-pending'}`}>
                        {process?.statut_recrutement || 'À démarrer'}
                      </span>
                      <span className={`recruitment-deadline ${process?.etat_deadline?.startsWith('Dépassée') ? 'deadline-overdue' : process?.etat_deadline?.startsWith('Deadline') ? 'deadline-soon' : ''}`}>
                        {process?.etat_deadline || 'Deadline à définir'}
                      </span>
                    </button>
                  )
                })
              ) : (
                <p className="recruitment-list-empty">
                  {fprs.length ? 'Aucune FPR trouvée.' : 'Aucune FPR disponible. Créez d’abord une FPR.'}
                </p>
              )}
            </div>
            <p className="recruitment-list-footer">
              Total CV calculé à partir des canaux activés · Échéance proche : 5 jours ou moins
            </p>
          </section>

          <section className="recruitment-detail-panel">
            {selectedFpr ? (
              <RecruitmentForm
                key={selectedFpr.id}
                fpr={selectedFpr}
                process={recruitmentByName.get(selectedFpr.nom_fpr)}
                onSaved={handleSaved}
                user={user}
              />
            ) : (
              <div className="recruitment-no-selection">
                <span aria-hidden="true">◈</span>
                <strong>{isLoading ? 'Chargement des données…' : 'Sélectionnez une FPR'}</strong>
                <p>Les informations de la demande et le formulaire de suivi apparaîtront ici.</p>
              </div>
            )}
          </section>
        </div>
        )}
      </div>
    </main>
  )
}

export default Recrutement
