import { useState } from 'react'
import { FprDocument } from '../Formulaire/Formulaire'
import { playSuccessSound } from '../../../uiFeedback'

const resultOptions = [
  ['res_apurement_backlog', 'Apurement de backlog'],
  ['res_sur_demande_do', 'Sur demande du DO'],
  ['res_augmentation_ca', 'Augmentation de CA'],
  ['res_reorganisation_pole', 'Réorganisation du pôle'],
  ['res_developpement_activite', 'Développement d’activité'],
]

const riskOptions = [
  ['risque_baisse_revenu', 'Baisse de revenu'],
  ['risque_non_atteinte_objectifs', 'Non atteinte des objectifs'],
]

const headcountFields = [
  ['effectif_dir_cdi', 'Effectif actuel — CDI'],
  ['effectif_dir_cdd', 'Effectif actuel — CDD'],
  ['effectif_dir_interimaire', 'Effectif actuel — Intérimaire'],
  ['effectif_dir_stages', 'Effectif actuel — Stages'],
  ['effectif_budget_cdi', 'Effectif budgété — CDI'],
  ['effectif_budget_cdd', 'Effectif budgété — CDD'],
  ['effectif_budget_interimaire', 'Effectif budgété — Intérimaire'],
  ['effectif_budget_stages', 'Effectif budgété — Stages'],
]

function initialPreparation(fpr) {
  return {
    res_apurement_backlog: fpr.res_apurement_backlog || false,
    res_sur_demande_do: fpr.res_sur_demande_do || false,
    res_augmentation_ca: fpr.res_augmentation_ca || false,
    res_reorganisation_pole: fpr.res_reorganisation_pole || false,
    res_developpement_activite: fpr.res_developpement_activite || false,
    risque_baisse_revenu: fpr.risque_baisse_revenu || false,
    risque_non_atteinte_objectifs: fpr.risque_non_atteinte_objectifs || false,
    effectif_dir_cdi: fpr.effectif_dir_cdi ?? '',
    effectif_dir_cdd: fpr.effectif_dir_cdd ?? '',
    effectif_dir_interimaire: fpr.effectif_dir_interimaire ?? '',
    effectif_dir_stages: fpr.effectif_dir_stages ?? '',
    effectif_budget_cdi: fpr.effectif_budget_cdi ?? '',
    effectif_budget_cdd: fpr.effectif_budget_cdd ?? '',
    effectif_budget_interimaire: fpr.effectif_budget_interimaire ?? '',
    effectif_budget_stages: fpr.effectif_budget_stages ?? '',
    recu_fiche_poste: fpr.recu_fiche_poste || false,
    recu_planning_integration: fpr.recu_planning_integration || false,
    prevu_budget: fpr.prevu_budget === null || fpr.prevu_budget === undefined
      ? ''
      : fpr.prevu_budget ? 'oui' : 'non',
    periode_budget: fpr.periode_budget || '',
    validateur_final: fpr.validateur_final || '',
  }
}

function FprRhPreparation({ fpr, onSaved, onClose }) {
  const [form, setForm] = useState(() => initialPreparation(fpr))
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')

  function updateField(event) {
    const { name, value, type, checked } = event.target
    setForm((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }))
  }

  async function savePreparation(event) {
    event.preventDefault()
    if (isSaving) return

    const payload = {
      ...form,
      ...Object.fromEntries(
        headcountFields.map(([name]) => [
          name,
          form[name] === '' ? null : Number(form[name]),
        ]),
      ),
      prevu_budget: form.prevu_budget === '' ? null : form.prevu_budget === 'oui',
      periode_budget: form.periode_budget.trim() || null,
    }

    setIsSaving(true)
    setError('')
    try {
      const response = await fetch(`/api/creation-fpr/${fpr.id}/preparation-rh`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const result = await response.json()
      if (!response.ok) {
        throw new Error(result.detail || 'La préparation RH n’a pas pu être enregistrée.')
      }
      playSuccessSound()
      onSaved(result)
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Une erreur inattendue s’est produite.',
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <section className="fpr-signing-workflow" aria-label={`Préparation RH de la FPR ${fpr.nom_fpr}`}>
      <div className="fpr-list-heading">
        <div>
          <h2>Préparation RH — {fpr.nom_fpr}</h2>
          <p>Complétez les rubriques RH et Budget avant de démarrer le circuit de signature.</p>
        </div>
        <button className="fpr-refresh-button" type="button" onClick={onClose}>Fermer</button>
      </div>
      <div className="fpr-document-workspace">
        <FprDocument fpr={fpr} />
        <form className="fpr-signing-panel" onSubmit={savePreparation}>
          <div className="fpr-signing-panel-heading">
            <span className="fpr-signing-icon" aria-hidden="true">RH</span>
            <div>
              <span>Étape préalable aux signatures</span>
              <h3>Informations à compléter par RH</h3>
            </div>
          </div>
          <p className="signature-help">
            Le demandeur a soumis sa demande. Complétez les informations RH manquantes,
            choisissez le valideur final et validez la complétude pour lancer les signatures.
          </p>

          <label className="form-field">
            <span>Valideur final <span className="required-mark">*</span></span>
            <select
              name="validateur_final"
              value={form.validateur_final}
              onChange={updateField}
              required
            >
              <option value="">Choisir DG ou DIROP…</option>
              <option value="dg">DG</option>
              <option value="dirop">DIROP</option>
            </select>
          </label>

          <fieldset className="check-fieldset">
            <legend>Résultats attendus</legend>
            <div className="check-options">
              {resultOptions.map(([name, label]) => (
                <label className="check-option" key={name}>
                  <input type="checkbox" name={name} checked={form[name]} onChange={updateField} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="check-fieldset">
            <legend>Risques en cas de non-recrutement</legend>
            <div className="check-options">
              {riskOptions.map(([name, label]) => (
                <label className="check-option" key={name}>
                  <input type="checkbox" name={name} checked={form[name]} onChange={updateField} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="form-group">
            <legend>Effectifs et budget</legend>
            <div className="creation-fpr-fields">
              {headcountFields.map(([name, label]) => (
                <label className="form-field" key={name}>
                  <span>{label}</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    name={name}
                    value={form[name]}
                    onChange={updateField}
                  />
                </label>
              ))}
              <label className="form-field">
                <span>Recrutement prévu au budget</span>
                <select name="prevu_budget" value={form.prevu_budget} onChange={updateField} required>
                  <option value="">Sélectionner…</option>
                  <option value="oui">Oui</option>
                  <option value="non">Non</option>
                </select>
              </label>
              <label className="form-field">
                <span>Période budgétaire</span>
                <input
                  name="periode_budget"
                  value={form.periode_budget}
                  onChange={updateField}
                  placeholder="Ex. 2026"
                  required={form.prevu_budget === 'oui'}
                />
              </label>
            </div>
          </fieldset>

          <fieldset className="check-fieldset">
            <legend>Éléments reçus</legend>
            <div className="check-options">
              <label className="check-option">
                <input
                  type="checkbox"
                  name="recu_fiche_poste"
                  checked={form.recu_fiche_poste}
                  onChange={updateField}
                />
                Fiche de poste
              </label>
              <label className="check-option">
                <input
                  type="checkbox"
                  name="recu_planning_integration"
                  checked={form.recu_planning_integration}
                  onChange={updateField}
                />
                Planning d’intégration
              </label>
            </div>
          </fieldset>

          {error && <p className="form-feedback form-error" role="alert">{error}</p>}
          <button className="fpr-signing-submit" type="submit" disabled={isSaving}>
            {isSaving ? 'Enregistrement…' : 'Valider la complétude RH et démarrer les signatures'}
          </button>
        </form>
      </div>
    </section>
  )
}

export default FprRhPreparation
