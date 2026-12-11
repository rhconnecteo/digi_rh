import PdfPages from './PdfPages'
import { useEffect, useState } from 'react'
import { SignaturePad } from '../Formulaire/Formulaire'
import { getSignatureSteps, getStepSignature } from '../Formulaire/signatureSteps'
import { playSuccessSound } from '../../../uiFeedback'

function todayAsLocalDate() {
  const date = new Date()
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 10)
}

function FprSignatureWorkflow({ fpr, user, onSaved, onClose }) {
  const signatureSteps = getSignatureSteps(fpr)
  const nextStepIndex = fpr.statut_fpr === 'Refusée' || signatureSteps.some(step => step.signatures.some(s => fpr[s.statusName] === 'Non accordé')) ? -1 : signatureSteps.findIndex((step) => !getStepSignature(step, fpr))
  const nextStep = signatureSteps[nextStepIndex]
  const nextSignature = nextStep?.signatures.find((signatureStep) => signatureStep.role === user.role)
  const [signature, setSignature] = useState(user.signature || '')
  const [decision, setDecision] = useState('')
  const [motifRefus, setMotifRefus] = useState('')
  const [dateSignature, setDateSignature] = useState(todayAsLocalDate)
  const [dateReception, setDateReception] = useState(fpr.date_reception_hrbp || todayAsLocalDate())
  const [signatureScale, setSignatureScale] = useState(0.65)
  const [signatureOffsetX, setSignatureOffsetX] = useState(0)
  const [signatureOffsetY, setSignatureOffsetY] = useState(0)
  const [previewUrl, setPreviewUrl] = useState('')
  const [isLoadingPreview, setIsLoadingPreview] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const signatureRole = nextSignature?.role
  const maxSignatureOffset = (1 - signatureScale) / 2

  function handleSignatureScaleChange(event) {
    const newScale = Number(event.target.value)
    const maxOffset = (1 - newScale) / 2
    setSignatureScale(newScale)
    setSignatureOffsetX((offset) => Math.min(maxOffset, Math.max(-maxOffset, offset)))
    setSignatureOffsetY((offset) => Math.min(maxOffset, Math.max(-maxOffset, offset)))
  }

  useEffect(() => {
    if (!signatureRole) return undefined

    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setIsLoadingPreview(true)
      setPreviewError('')
      try {
        const previewSignature = signature.startsWith('data:image/png;base64,')
          ? signature.slice('data:image/png;base64,'.length)
          : signature
        const response = await fetch(`/api/creation-fpr/${fpr.id}/pdf/preview`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            signature_base64: previewSignature || null,
            signature_scale: signatureScale,
            signature_offset_x: signatureOffsetX,
            signature_offset_y: signatureOffsetY,
            statut_validation: decision || null,
            date_signature: dateSignature || null,
            ...(signatureRole === 'rh' ? { date_reception_hrbp: dateReception || null } : {}),
          }),
        })
        if (!response.ok) {
          const result = await response.json()
          throw new Error(result.detail || 'Impossible de générer l’aperçu PDF.')
        }

        const pdf = await response.blob()
        if (!pdf.type.includes('application/pdf')) {
          throw new Error('Le serveur n’a pas renvoyé un aperçu PDF valide.')
        }
        setPreviewUrl(URL.createObjectURL(pdf))
      } catch (previewLoadError) {
        if (!controller.signal.aborted) {
          setPreviewError(
            previewLoadError instanceof Error
              ? previewLoadError.message
              : 'Une erreur est survenue pendant la génération de l’aperçu PDF.',
          )
        }
      } finally {
        if (!controller.signal.aborted) setIsLoadingPreview(false)
      }
    }, 250)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [
    dateReception,
    dateSignature,
    decision,
    fpr.id,
    signature,
    signatureOffsetX,
    signatureOffsetY,
    signatureRole,
    signatureScale,
  ])

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  async function saveSignature() {
    if (!nextStep || !nextSignature) return
    if (decision === 'Non accordé' && !motifRefus.trim()) { setError('Le motif de refus est obligatoire.'); return }
    if (!signature || !decision || !dateSignature) {
      setError('La décision, la date et la signature PNG sont obligatoires.')
      return
    }
    if (nextSignature.role === 'rh' && !dateReception) {
      setError('La date de réception HRBP est obligatoire pour la validation RH.')
      return
    }

    setIsSaving(true)
    setError('')
    try {
      const signatureBase64 = signature.startsWith('data:image/png;base64,')
        ? signature.slice('data:image/png;base64,'.length)
        : signature
      const response = await fetch(
        `/api/creation-fpr/${fpr.id}/signatures/${nextSignature.role}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            signature_base64: signatureBase64,
            signature_scale: signatureScale,
            signature_offset_x: signatureOffsetX,
            signature_offset_y: signatureOffsetY,
            statut_validation: decision,
            motif_refus: decision === 'Non accordé' ? motifRefus.trim() : null,
            date_signature: dateSignature,
            ...(nextSignature.role === 'rh' ? { date_reception_hrbp: dateReception } : {}),
          }),
        },
      )
      const result = await response.json()
      if (!response.ok) {
        throw new Error(result.detail || 'La sauvegarde de la signature a échoué.')
      }
      playSuccessSound()
      onSaved(result)
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Une erreur inattendue s'est produite.",
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <section className="fpr-signing-page" aria-label={`Signatures de la FPR ${fpr.nom_fpr}`}>
      <header className="fpr-signing-page-header">
        <div>
          <span className="fpr-signing-eyebrow">Espace de validation</span>
          <h2>Signature — {fpr.nom_fpr}</h2>
          <p>Vérifiez votre signature sur le PDF avant de l’enregistrer.</p>
        </div>
        <button className="fpr-refresh-button" type="button" onClick={onClose}>
          Retour à la liste
        </button>
      </header>

      <ol className="signature-progress" aria-label="Progression des signatures">
        {signatureSteps.map((step, index) => (
          <li
            key={step.label}
            className={getStepSignature(step, fpr) ? 'complete' : index === nextStepIndex ? 'current' : ''}
          >
            <span className="step-dot">{getStepSignature(step, fpr) ? '✓' : index + 1}</span>
            <span className="step-label">{step.label}</span>
          </li>
        ))}
      </ol>

      {nextStep ? (
        nextSignature ? (
          <div className="fpr-signing-workspace">
            <section className="fpr-signing-preview" aria-label="Aperçu du PDF signé">
              <div className="fpr-signing-preview-heading">
                <div>
                  <strong>Aperçu du PDF</strong>
                  <span>Page 2 · votre signature apparaît dans son bloc final.</span>
                </div>
                {isLoadingPreview && <span role="status">Mise à jour…</span>}
              </div>
              {previewError && <p className="form-feedback form-error" role="alert">{previewError}</p>}
              {previewUrl ? (
                <PdfPages
                  src={`${previewUrl}#page=2&view=Fit&pagemode=none`}
                  title={`Aperçu PDF de la FPR ${fpr.nom_fpr}`}
                />
              ) : (
                <div className="fpr-signing-preview-empty" role="status">
                  Génération de l’aperçu PDF…
                </div>
              )}
            </section>

            <aside className="fpr-signing-panel" aria-label="Zone de signature">
              <div className="fpr-signing-panel-heading">
                <span className="fpr-signing-icon" aria-hidden="true">✍</span>
                <div>
                  <span>Étape {nextStepIndex + 1} sur {signatureSteps.length}</span>
                  <h3>Signature {nextSignature.role.toUpperCase()}</h3>
                </div>
              </div>
              <p className="signature-help">
                Connecté en tant que <strong>{user.display_name}</strong>. Votre compte signe avec le rôle {nextSignature.role.toUpperCase()}.
              </p>
              {user.signature && (
                <p className="signature-help">
                  La signature enregistrée dans votre compte est chargée. Vous pouvez l’utiliser telle quelle ou la remplacer.
                </p>
              )}
              <label className="form-field">
                <span>Décision de validation <span className="required-mark">*</span></span>
                <select value={decision} onChange={(event) => setDecision(event.target.value)} required>
                  <option value="">Sélectionner…</option>
                  <option value="Accordé">Accordé</option>
                  <option value="Non accordé">Non accordé</option>
                </select>
              </label>
              {decision === "Non accordé" && <label className="form-field"><span>Motif de refus *</span><textarea value={motifRefus} onChange={event => setMotifRefus(event.target.value)} required maxLength={4000} rows={4} /></label>}
              <label className="form-field">
                <span>Date de signature <span className="required-mark">*</span></span>
                <input
                  type="date"
                  value={dateSignature}
                  onChange={(event) => setDateSignature(event.target.value)}
                  required
                />
              </label>
              {nextSignature.role === 'rh' && (
                <label className="form-field">
                  <span>Date de réception HRBP / TM <span className="required-mark">*</span></span>
                  <input
                    type="date"
                    value={dateReception}
                    onChange={(event) => setDateReception(event.target.value)}
                    required
                  />
                </label>
              )}
              <SignaturePad
                label="Dessinez ou importez la signature PNG"
                name={nextSignature.name}
                value={signature}
                savedSignature={user.signature || ''}
                onChange={(_name, value) => {
                  setSignature(value || '')
                  setError('')
                }}
              />
              <fieldset className="signature-adjustments">
                <legend>Ajuster la signature dans le PDF</legend>
                <label>
                  <span>Taille <output>{Math.round(signatureScale * 100)} %</output></span>
                  <input
                    type="range"
                    min="0.25"
                    max="1"
                    step="0.05"
                    value={signatureScale}
                    onChange={handleSignatureScaleChange}
                  />
                </label>
                <label>
                  <span>Position horizontale <output>{Math.round(signatureOffsetX * 100)} %</output></span>
                  <input
                    type="range"
                    min={-maxSignatureOffset}
                    max={maxSignatureOffset}
                    step="0.01"
                    value={signatureOffsetX}
                    onChange={(event) => setSignatureOffsetX(Number(event.target.value))}
                    disabled={maxSignatureOffset === 0}
                  />
                </label>
                <label>
                  <span>Position verticale <output>{Math.round(signatureOffsetY * 100)} %</output></span>
                  <input
                    type="range"
                    min={-maxSignatureOffset}
                    max={maxSignatureOffset}
                    step="0.01"
                    value={signatureOffsetY}
                    onChange={(event) => setSignatureOffsetY(Number(event.target.value))}
                    disabled={maxSignatureOffset === 0}
                  />
                </label>
              </fieldset>
              {error && <p className="form-feedback form-error" role="alert">{error}</p>}
              <button
                className="fpr-signing-submit"
                type="button"
                onClick={saveSignature}
                disabled={isSaving}
              >
                {isSaving ? 'Enregistrement…' : 'Enregistrer ma validation'}
              </button>
              <p className="fpr-signing-note">
                La taille et la position visibles dans l’aperçu seront appliquées au PDF final.
              </p>
            </aside>
          </div>
        ) : (
          <div className="fpr-signing-waiting" role="status">
            <strong>Prochaine validation : {nextStep.label}</strong>
            <span>Cette FPR sera accessible au compte associé à ce rôle après les validations précédentes.</span>
          </div>
        )
      ) : (
        <div className="fpr-signing-waiting" role="status">
          <strong>Les quatre étapes de signature sont terminées.</strong>
          <span>Vous pouvez fermer cet espace pour afficher ou télécharger le PDF final.</span>
        </div>
      )}
    </section>
  )
}

export default FprSignatureWorkflow
