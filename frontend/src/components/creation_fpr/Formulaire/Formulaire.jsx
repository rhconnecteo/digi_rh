import { useEffect, useRef, useState } from 'react'
import './Formulaire.css'
import { getSignatureSteps, getStepSignature } from './signatureSteps'
import { playSuccessSound } from '../../../uiFeedback'

const initialForm = {
  date_demande: '',
  duree: '',
  pole: '',
  fonction: '',
  statut: '',
  niveau: '',
  nombre_a_recruter: '1',
  raison_recrutement: '',
  direction: '',
  lieu_travail: '',
  superieur_hierarchique: '',
  motif_demande: '',
  effectif_actuel_poste: '0',
  type_contrat: '',
  duree_contrat: '',
  nb_subordonnes: '',
}

const resultatsOptions = [
  { name: 'res_apurement_backlog', label: 'Apurement de backlog' },
  { name: 'res_sur_demande_do', label: 'Sur demande du DO' },
  { name: 'res_augmentation_ca', label: 'Augmentation de CA' },
  { name: 'res_reorganisation_pole', label: 'Réorganisation du pôle' },
  { name: 'res_developpement_activite', label: 'Développement d’activité' },
]
const risquesOptions = [
  { name: 'risque_baisse_revenu', label: 'Baisse de revenu' },
  { name: 'risque_non_atteinte_objectifs', label: 'Non atteinte des objectifs' },
]

function addWorkingDays(dateValue, durationValue) {
  if (!dateValue || durationValue === '') return ''

  const [year, month, day] = dateValue.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  const duration = Number(durationValue)

  if (!Number.isSafeInteger(duration) || duration < 0) return ''
  if (duration === 0) return dateValue

  date.setDate(date.getDate() + 1)
  if (Number.isNaN(date.getTime()) || date.getFullYear() > 9999) return ''

  while (date.getDay() === 0 || date.getDay() === 6) {
    date.setDate(date.getDate() + 1)
  }

  const daysAfterFirst = duration - 1
  const fullWeeks = Math.floor(daysAfterFirst / 5)
  let remainingDays = daysAfterFirst % 5
  date.setDate(date.getDate() + fullWeeks * 7)

  if (Number.isNaN(date.getTime()) || date.getFullYear() > 9999) return ''

  while (remainingDays > 0) {
    date.setDate(date.getDate() + 1)
    if (date.getDay() !== 0 && date.getDay() !== 6) remainingDays -= 1
  }

  if (date.getFullYear() > 9999) return ''

  const yearPart = date.getFullYear()
  const monthPart = String(date.getMonth() + 1).padStart(2, '0')
  const dayPart = String(date.getDate()).padStart(2, '0')
  return `${yearPart}-${monthPart}-${dayPart}`
}

function generateFprReference({ fonction, date_demande, pole }) {
  if (!fonction || !date_demande || !pole) return ''

  const functionInitials = fonction
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .split(/\s+/)
    .map((word) => word.replace(/[^A-Za-z0-9]/g, ''))
    .filter(Boolean)
    .map((word) => word[0].toUpperCase())
    .join('')
  const poleCode = pole
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
  const [, year, month] = date_demande.match(/^(\d{4})-(\d{2})-\d{2}$/) || []

  if (!functionInitials || !poleCode || !month || !year) return ''
  return `F${functionInitials}${month}${year.slice(-2)}${poleCode}`
}

export function SignaturePad({
  label,
  name,
  value,
  onChange,
  savedSignature = '',
}) {
  const canvasRef = useRef(null)
  const hasStroke = useRef(false)
  const hasUserDrawing = useRef(false)
  const lastCanvasValue = useRef('')
  const [isDrawing, setIsDrawing] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    if (value === lastCanvasValue.current) return

    hasStroke.current = false
    hasUserDrawing.current = false
    context.clearRect(0, 0, canvas.width, canvas.height)
    if (!value) return

    let isCancelled = false
    const image = new Image()
    image.onload = () => {
      if (isCancelled || hasUserDrawing.current) return
      const scale = Math.min(canvas.width / image.width, canvas.height / image.height)
      const width = image.width * scale
      const height = image.height * scale
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.drawImage(
        image,
        (canvas.width - width) / 2,
        (canvas.height - height) / 2,
        width,
        height,
      )
    }
    image.src = value.startsWith('data:image/png;base64,')
      ? value
      : `data:image/png;base64,${value}`

    return () => {
      isCancelled = true
    }
  }, [value])

  function getContext() {
    return canvasRef.current?.getContext('2d')
  }

  function getPosition(event) {
    const canvas = canvasRef.current
    const bounds = canvas.getBoundingClientRect()
    return {
      x: (event.clientX - bounds.left) * (canvas.width / bounds.width),
      y: (event.clientY - bounds.top) * (canvas.height / bounds.height),
    }
  }

  function handlePointerDown(event) {
    const context = getContext()
    if (!context) return

    event.currentTarget.setPointerCapture(event.pointerId)
    if (!hasUserDrawing.current) {
      context.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height)
      hasUserDrawing.current = true
    }
    const { x, y } = getPosition(event)
    context.beginPath()
    context.moveTo(x, y)
    hasStroke.current = false
    setIsDrawing(true)
  }

  function handlePointerMove(event) {
    if (!isDrawing) return

    const context = getContext()
    if (!context) return

    const { x, y } = getPosition(event)
    context.lineWidth = 2 * (canvasRef.current.width / canvasRef.current.clientWidth)
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.strokeStyle = '#183650'
    context.lineTo(x, y)
    context.stroke()
    hasStroke.current = true
  }

  function handlePointerUp() {
    setIsDrawing(false)
    if (hasStroke.current) {
      const encoded = canvasRef.current.toDataURL('image/png').split(',')[1]
      lastCanvasValue.current = encoded
      onChange(name, encoded)
      hasStroke.current = false
    }
  }

  function clearSignature() {
    const canvas = canvasRef.current
    const context = getContext()
    if (canvas && context) context.clearRect(0, 0, canvas.width, canvas.height)
    hasStroke.current = false
    hasUserDrawing.current = false
    lastCanvasValue.current = ''
    onChange(name, null)
  }

  function loadPngSignature(event) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    if (file.type !== 'image/png') {
      input.setCustomValidity('Sélectionnez un fichier PNG.')
      input.reportValidity()
      input.value = ''
      return
    }
    if (file.size > 1_000_000) {
      input.setCustomValidity('La signature PNG doit faire au maximum 1 Mo.')
      input.reportValidity()
      input.value = ''
      return
    }
    input.setCustomValidity('')
    const reader = new FileReader()
    reader.onload = () => {
      const encoded = typeof reader.result === 'string'
        ? reader.result.split(',')[1]
        : ''
      if (!encoded?.startsWith('iVBORw0KGgo')) {
        input.setCustomValidity('Le contenu du fichier ne semble pas être une image PNG valide.')
        input.reportValidity()
        input.value = ''
        return
      }
      onChange(name, encoded)
    }
    reader.onerror = () => {
      input.setCustomValidity('Le fichier PNG n’a pas pu être lu.')
      input.reportValidity()
    }
    reader.readAsDataURL(file)
  }

  return (
    <div className="signature-field">
      <div className="signature-field-heading">
        <span>{label}</span>
        <div className="signature-field-actions">
          {savedSignature && value !== savedSignature && (
            <button
              type="button"
              className="signature-use-saved"
              onClick={() => onChange(name, savedSignature)}
            >
              Utiliser ma signature du compte
            </button>
          )}
          <button type="button" className="signature-clear" onClick={clearSignature} disabled={!value}>
            Effacer
          </button>
        </div>
      </div>
      <label className="signature-upload">
        <span>Importer une signature PNG</span>
        <input type="file" accept="image/png,.png" onChange={loadPngSignature} />
      </label>
      <canvas
        ref={canvasRef}
        className="signature-canvas"
        width="1200"
        height="320"
        aria-label={`Signature ${label}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onLostPointerCapture={handlePointerUp}
      />
    </div>
  )
}

const recruitmentDescriptions = {
  'Nomination au poste': 'Mouvement interne vers une nouvelle fonction.',
  'CDD-sation': 'Passage vers un contrat à durée déterminée.',
  'CDI-sation': 'Passage vers un contrat à durée indéterminée.',
  'Nouveau poste': 'Création d’un poste qui n’existe pas encore.',
  Rajout: 'Augmentation de l’effectif sur un poste existant.',
  Remplacement: 'Remplacement d’un collaborateur sur un poste existant.',
}

function formatDocumentDate(value) {
  if (!value) return '—'
  return new Date(`${value}T00:00:00`).toLocaleDateString('fr-FR')
}

function DocumentField({ label, value }) {
  return (
    <div className="fpr-document-field">
      <span>{label}</span>
      <strong>{value === null || value === undefined || value === '' ? '—' : value}</strong>
    </div>
  )
}

export function FprDocument({ fpr }) {
  const signatureSteps = getSignatureSteps(fpr)
  return (
    <article className="fpr-document-sheet" aria-label={`Fiche FPR ${fpr.nom_fpr}`}>
      <header className="fpr-document-header">
        <div className="fpr-document-brand">
          <span className="fpr-document-brand-mark">FPR</span>
          <span>Ressources humaines</span>
        </div>
        <div className="fpr-document-heading">
          <span>Demande de recrutement</span>
          <h2>Fiche préalable au recrutement</h2>
        </div>
        <div className="fpr-document-reference">
          <strong>{fpr.nom_fpr}</strong>
        </div>
      </header>

      <section className="fpr-document-section">
        <h3>Identification de la demande</h3>
        <div className="fpr-document-fields">
          <DocumentField label="Demandeur" value={fpr.demandeur} />
          <DocumentField label="Date de la demande" value={formatDocumentDate(fpr.date_demande)} />
          <DocumentField label="Motif de la demande" value={fpr.motif_demande} />
          <DocumentField label="Titre du poste" value={fpr.fonction} />
          <DocumentField label="Direction" value={fpr.direction} />
          <DocumentField label="Pôle" value={fpr.pole} />
          <DocumentField label="Lieu de travail" value={fpr.lieu_travail} />
          <DocumentField label="Supérieur hiérarchique" value={fpr.superieur_hierarchique} />
          <DocumentField label="Niveau" value={fpr.niveau} />
          <DocumentField label="Nombre de subordonnés" value={fpr.nb_subordonnes} />
        </div>
      </section>

      <section className="fpr-document-section">
        <h3>Informations sur le recrutement</h3>
        <div className="fpr-document-fields">
          <DocumentField label="Nombre à recruter" value={fpr.nombre_a_recruter} />
          <DocumentField label="Effectif actuel" value={fpr.effectif_actuel_poste} />
          <DocumentField label="Type de contrat" value={fpr.type_contrat} />
          <DocumentField label="Durée du contrat" value={fpr.duree_contrat} />
          <DocumentField label="Statut" value={fpr.statut} />
          <DocumentField
            label="Résultats attendus"
            value={resultatsOptions.filter((option) => fpr[option.name]).map((option) => option.label).join(', ')}
          />
          <DocumentField
            label="Risques si non recruté"
            value={risquesOptions.filter((option) => fpr[option.name]).map((option) => option.label).join(', ')}
          />
        </div>
        <div className="fpr-document-justification">
          <span>Justification du recrutement</span>
          <p>{fpr.raison_recrutement || 'Aucune justification renseignée.'}</p>
        </div>
      </section>

      <section className="fpr-document-section">
        <h3>Budget et ressources humaines</h3>
        <div className="fpr-document-fields">
          <DocumentField label="Recrutement prévu au budget" value={fpr.prevu_budget === null ? '' : fpr.prevu_budget ? 'Oui' : 'Non'} />
          <DocumentField label="Période budgétaire" value={fpr.periode_budget} />
          <DocumentField label="Effectif actuel — CDI / CDD" value={`${fpr.effectif_dir_cdi ?? '—'} / ${fpr.effectif_dir_cdd ?? '—'}`} />
          <DocumentField label="Effectif actuel — Intérimaire / Stages" value={`${fpr.effectif_dir_interimaire ?? '—'} / ${fpr.effectif_dir_stages ?? '—'}`} />
          <DocumentField label="Budget — CDI / CDD" value={`${fpr.effectif_budget_cdi ?? '—'} / ${fpr.effectif_budget_cdd ?? '—'}`} />
          <DocumentField label="Budget — Intérimaire / Stages" value={`${fpr.effectif_budget_interimaire ?? '—'} / ${fpr.effectif_budget_stages ?? '—'}`} />
          <DocumentField label="Fiche de poste reçue" value={fpr.recu_fiche_poste ? 'Oui' : 'Non'} />
          <DocumentField label="Planning d’intégration reçu" value={fpr.recu_planning_integration ? 'Oui' : 'Non'} />
          <DocumentField label="Réception HRBP / TM" value={formatDocumentDate(fpr.date_reception_hrbp)} />
          <DocumentField label="Préparation RH" value={fpr.preparation_rh_complete ? 'Complétée' : 'En attente'} />
          <DocumentField label="Statut FPR" value={fpr.statut_fpr} />
        </div>
      </section>

      <section className="fpr-document-section fpr-document-signatures">
        <div className="fpr-document-signatures-heading">
          <div>
            <h3>Circuit de validation</h3>
            <p>Les validations sont enregistrées au fur et à mesure.</p>
          </div>
          <span>{signatureSteps.filter((step) => getStepSignature(step, fpr)).length}/{signatureSteps.length} validées</span>
        </div>
        <div className="fpr-document-signature-grid">
          {signatureSteps.map((step, index) => (
            <div className="fpr-document-signature" key={step.label}>
              <span className="fpr-document-signature-role">{step.label}</span>
              {getStepSignature(step, fpr) ? (
                <img
                  src={`data:image/png;base64,${fpr[getStepSignature(step, fpr).name]}`}
                  alt={`Signature ${getStepSignature(step, fpr).role.toUpperCase()}`}
                />
              ) : (
                <span className="fpr-document-signature-pending">
                  {index === signatureSteps.findIndex((item) => !getStepSignature(item, fpr))
                    ? 'À valider'
                    : 'En attente'}
                </span>
              )}
              <span className="fpr-document-signature-pending">
                {getStepSignature(step, fpr)
                  ? fpr[getStepSignature(step, fpr).statusName]
                  : 'Statut en attente'}
              </span>
              <span className="fpr-document-signature-pending">
                {getStepSignature(step, fpr)
                  ? fpr[getStepSignature(step, fpr).signerName]
                  : 'Nom en attente'}
                {getStepSignature(step, fpr)?.dateName
                  && fpr[getStepSignature(step, fpr).dateName]
                  ? ` • ${formatDocumentDate(fpr[getStepSignature(step, fpr).dateName])}`
                  : ''}
              </span>
              <span className="fpr-document-signature-line" />
            </div>
          ))}
        </div>
      </section>

      <footer className="fpr-document-footer">
        Document interne • {fpr.nom_fpr}
      </footer>
    </article>
  )
}

function Formulaire({
  onCreated,
  motifDemande,
  fonctionOptions,
  isLoadingFunctions,
  functionsError,
}) {
  const [form, setForm] = useState(initialForm)
  const [selectedFunctionIndex, setSelectedFunctionIndex] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const dateEmbauche = addWorkingDays(form.date_demande, form.duree)
  const generatedReference = generateFprReference(form)
  const contractDurationRequired = ['CDD', 'Stage'].includes(form.statut)

  function handleChange(event) {
    const { name, value } = event.target
    setForm((currentForm) => ({ ...currentForm, [name]: value }))
    setError('')
  }

  function handleFunctionChange(event) {
    const selectedIndex = event.target.value
    const selectedFunction = selectedIndex === ''
      ? null
      : fonctionOptions[Number(selectedIndex)]
    setSelectedFunctionIndex(selectedIndex)
    setForm((currentForm) => ({
      ...currentForm,
      fonction: selectedFunction?.fonction || '',
      direction: selectedFunction?.direction || '',
      pole: selectedFunction?.pole || '',
      niveau: selectedFunction?.niveau || '',
    }))
    setError('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (isSubmitting) return
    setIsSubmitting(true)
    setError('')

    const toOptionalInteger = (value) => value === '' ? null : Number(value)
    const payload = {
      ...form,
      nom_fpr: generatedReference,
      motif_demande: motifDemande,
      duree: form.duree === '' ? null : Number(form.duree),
      nombre_a_recruter: Number(form.nombre_a_recruter),
      effectif_actuel_poste: Number(form.effectif_actuel_poste),
      nb_subordonnes: toOptionalInteger(form.nb_subordonnes),
      type_de_recrutement: motifDemande,
    }

    try {
      const response = await fetch('/api/creation-fpr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.detail || 'La création de la FPR a échoué.')
      }

      playSuccessSound()
      setForm(initialForm)
      setSelectedFunctionIndex('')
      onCreated(result)
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Une erreur inattendue s'est produite.",
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const functionNameCounts = fonctionOptions.reduce((counts, option) => {
    counts.set(option.fonction, (counts.get(option.fonction) || 0) + 1)
    return counts
  }, new Map())

  return (
    <section className="creation-form-section">
      <div className="creation-view-heading">
        <div>
          <h2>Nouvelle demande</h2>
          <p>Les champs marqués d’un astérisque sont obligatoires.</p>
        </div>
        <span className="view-heading-icon" aria-hidden="true">＋</span>
      </div>

      <div className="recruitment-reason" role="status">
        <strong>Raison du recrutement : {motifDemande}</strong>
        <span>{recruitmentDescriptions[motifDemande]}</span>
        <span className="fpr-reference-hint">La référence FPR est générée automatiquement à partir de la fonction, de la date et du pôle.</span>
      </div>

      <form className="creation-fpr-form" onSubmit={handleSubmit}>
        <fieldset className="form-group">
          <legend>Identification de la demande</legend>
          <div className="creation-fpr-fields">
            <label className="form-field">
              <span>Date de la demande <span className="required-mark">*</span></span>
              <input name="date_demande" type="date" value={form.date_demande} onChange={handleChange} required />
            </label>
            <label className="form-field">
              <span>Titre du poste <span className="required-mark">*</span></span>
              <select
                value={selectedFunctionIndex}
                onChange={handleFunctionChange}
                required
                disabled={isLoadingFunctions || Boolean(functionsError) || !fonctionOptions.length}
              >
                <option value="">
                  {isLoadingFunctions
                    ? 'Chargement des fonctions…'
                    : fonctionOptions.length
                      ? 'Sélectionner une fonction…'
                      : 'Aucune fonction disponible dans le catalogue'}
                </option>
                {fonctionOptions.map((option, index) => {
                  const label = functionNameCounts.get(option.fonction) > 1
                    ? `${option.fonction} — ${option.direction} · ${option.pole} · ${option.niveau}`
                    : option.fonction
                  return <option key={`${option.fonction}-${index}`} value={index}>{label}</option>
                })}
              </select>
              {functionsError && <span role="alert">{functionsError}</span>}
              {!isLoadingFunctions && !functionsError && !fonctionOptions.length && (
                <span role="alert">Le catalogue des fonctions est vide. Contactez l’administration pour le renseigner.</span>
              )}
            </label>
            <label className="form-field">
              <span>Direction</span>
              <input name="direction" value={form.direction} readOnly />
            </label>
            <label className="form-field">
              <span>Pôle</span>
              <input name="pole" value={form.pole} readOnly />
            </label>
            <label className="form-field">
              <span>Niveau</span>
              <input name="niveau" value={form.niveau} readOnly />
            </label>
            <label className="form-field">
              <span>Nom de la FPR</span>
              <input value={generatedReference} readOnly aria-label="Nom de la FPR généré automatiquement" />
            </label>
            <label className="form-field">
              <span>Lieu de travail</span>
              <input name="lieu_travail" value={form.lieu_travail} onChange={handleChange} />
            </label>
            <label className="form-field">
              <span>Supérieur hiérarchique</span>
              <input name="superieur_hierarchique" value={form.superieur_hierarchique} onChange={handleChange} />
            </label>
            <label className="form-field">
              <span>Nombre de subordonnés</span>
              <input name="nb_subordonnes" type="number" min="0" step="1" value={form.nb_subordonnes} onChange={handleChange} />
            </label>
          </div>
        </fieldset>

        <fieldset className="form-group">
          <legend>Informations sur le recrutement</legend>
          <div className="creation-fpr-fields">
            <label className="form-field">
              <span>Nombre à recruter</span>
              <input name="nombre_a_recruter" type="number" min="0" step="1" value={form.nombre_a_recruter} onChange={handleChange} />
            </label>
            {motifDemande !== 'Nouveau poste' && (
              <label className="form-field">
                <span>Effectif actuel sur le poste</span>
                <input name="effectif_actuel_poste" type="number" min="0" step="1" value={form.effectif_actuel_poste} onChange={handleChange} />
              </label>
            )}
            <label className="form-field">
              <span>Type de contrat</span>
              <select name="type_contrat" value={form.type_contrat} onChange={handleChange}>
                <option value="">Sélectionner…</option>
                <option value="Local">Local</option>
                <option value="Expat">Expat</option>
              </select>
            </label>
            <label className="form-field">
              <span>Statut du contrat</span>
              <select name="statut" value={form.statut} onChange={handleChange}>
                <option value="">Sélectionner…</option>
                <option value="CDI">CDI</option>
                <option value="CDD">CDD</option>
                <option value="Intérimaire">Intérimaire</option>
                <option value="Stage">Stagiaire</option>
              </select>
            </label>
            <label className="form-field">
              <span>
                Durée du CDD / stage
                {contractDurationRequired && <span className="required-mark"> *</span>}
              </span>
              <input
                name="duree_contrat"
                value={form.duree_contrat}
                onChange={handleChange}
                placeholder="Ex. 6 mois"
                required={contractDurationRequired}
              />
            </label>
            <label className="form-field">
              <span>Délai de recrutement (jours ouvrables)</span>
              <input name="duree" type="number" min="0" step="1" value={form.duree} onChange={handleChange} />
            </label>
            <label className="form-field">
              <span>Date d'embauche calculée</span>
              <input type="date" value={dateEmbauche} readOnly />
            </label>
            <label className="form-field form-field-wide">
              <span>Justification — {motifDemande.toLowerCase()}</span>
              <textarea
                name="raison_recrutement"
                value={form.raison_recrutement}
                onChange={handleChange}
                rows="4"
              />
            </label>
          </div>
        </fieldset>

        {error && <p className="form-feedback form-error" role="alert">{error}</p>}

        <div className="creation-fpr-actions">
          <button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Enregistrement…' : 'Créer la FPR et ouvrir la liste'}
          </button>
        </div>
      </form>
    </section>
  )
}

export default Formulaire