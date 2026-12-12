import PdfPages from './PdfPages'
import { useEffect, useState } from 'react'
import './ListeFpr.css'
import FprSignatureWorkflow from './FprSignatureWorkflow'
import FprRhPreparation from './FprRhPreparation'
import { getSignatureSteps, isStepComplete } from '../Formulaire/signatureSteps'

function formatDate(value) {
  if (!value) return '—'
  return new Date(`${value}T00:00:00`).toLocaleDateString('fr-FR')
}


function CorrectionFpr({fpr,onSaved,onClose}) {
  const fields = [
    ['date_demande','Date de demande','date'], ['fonction','Fonction'], ['direction','Direction'], ['pole','Pôle'], ['niveau','Niveau'],
    ['superieur_hierarchique','Supérieur hiérarchique'], ['lieu_travail','Lieu de travail'], ['nb_subordonnes','Nombre de subordonnés','number'],
    ['type_de_recrutement','Motif du recrutement'], ['motif_demande','Motif de la demande'], ['nombre_a_recruter','Nombre à recruter','number'],
    ['effectif_actuel_poste','Effectif actuel','number'], ['type_contrat','Type de contrat'], ['statut','Statut du contrat'],
    ['duree_contrat','Durée du contrat'], ['date_embauche',"Date d'intégration souhaitée",'date'], ['raison_recrutement','Justification']
  ]
  const [form,setForm] = useState(()=>Object.fromEntries(fields.map(([key])=>[key,fpr[key]??''])))
  const [options,setOptions] = useState([])
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  useEffect(()=>{fetch('/api/creation-fpr/fonctions').then(r=>{if(!r.ok)throw Error('Catalogue indisponible');return r.json()}).then(setOptions).catch(e=>setError(e.message))},[])
  async function save(event) {
    event.preventDefault();setBusy(true);setError('')
    try {
      const payload=Object.fromEntries(fields.map(([key,,type])=>[key,form[key]===''?null:type==='number'?Number(form[key]):form[key]]))
      const response=await fetch('/api/creation-fpr/'+fpr.id+'/correction',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
      const data=await response.json()
      if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:JSON.stringify(data.detail))
      onSaved(data)
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  return <section className="fpr-list-section"><h2>Modifier — {fpr.nom_fpr}</h2><p role="status">Motif du refus : {fpr.motif_refus || 'Non renseigné'}</p>
    <form onSubmit={save}><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(240px,1fr))',gap:16}}>
    {fields.map(([key,label,type])=><label className="form-field" key={key}><span>{label}</span>
    {key==='fonction'?<select value={JSON.stringify([form.fonction,form.direction,form.pole,form.niveau])} onChange={e=>{const [fonction,direction,pole,niveau]=JSON.parse(e.target.value);setForm(v=>({...v,fonction,direction,pole,niveau}))}}>
    <option value={JSON.stringify([form.fonction,form.direction,form.pole,form.niveau])}>{form.fonction} — {form.pole}</option>
    {options.map((o,i)=><option key={i} value={JSON.stringify([o.fonction,o.direction,o.pole,o.niveau])}>{o.fonction} — {o.pole} — {o.direction}</option>)}</select>
    :key==='raison_recrutement'?<textarea value={form[key]} onChange={e=>setForm(v=>({...v,[key]:e.target.value}))}/>
    :['type_de_recrutement','type_contrat','statut'].includes(key)?<select value={form[key]} onChange={e=>setForm(v=>({...v,[key]:e.target.value}))}><option value="">Sélectionner</option>{[...new Set([form[key],...(key==='type_de_recrutement'?['Nouveau poste','Rajout','Remplacement']:key==='type_contrat'?['Local','Expat']:['CDI','CDD','Intérimaire','Stagiaire'])])].filter(Boolean).map(o=><option key={o}>{o}</option>)}</select>
    :<input type={type||'text'} value={form[key]} readOnly={['direction','pole','niveau'].includes(key)} min={type==='number'?0:undefined} required={['date_demande','date_embauche','nombre_a_recruter'].includes(key)} onChange={e=>setForm(v=>({...v,[key]:e.target.value}))}/>}</label>)}
    </div>{error&&<p role="alert">{error}</p>}<div className="fpr-document-actions"><button type="button" onClick={onClose} disabled={busy}>Annuler</button><button type="submit" className="fpr-document-preview-button" disabled={busy}>{busy?'Enregistrement…':'Soumettre à nouveau aux RH'}</button></div></form></section>
}

function ListeFpr({
  fprs,
  user,
  isLoading,
  error,
  onRefresh,
  onRetry,
  onFprUpdated,
  openPendingTaskRequest,
}) {
  const [search, setSearch] = useState('')
  const [correction,setCorrection] = useState(null)
  const [selectedPdfId, setSelectedPdfId] = useState('')
  const [signatureFpr, setSignatureFpr] = useState(null)
  const [preparationFpr, setPreparationFpr] = useState(null)
  const [signatureError, setSignatureError] = useState('')
  const [isLoadingSignatureFpr, setIsLoadingSignatureFpr] = useState(false)
  const [completedTaskRequestId, setCompletedTaskRequestId] = useState(null)
  const isLoadingRequestedTask = Boolean(
    openPendingTaskRequest
    && completedTaskRequestId !== openPendingTaskRequest.requestId,
  )
  const normalizedSearch = search.trim().toLocaleLowerCase('fr-FR')
  const filteredFprs = fprs.filter((fpr) =>
    [
      fpr.nom_fpr,
      fpr.demandeur,
      fpr.pole,
      fpr.fonction,
      fpr.statut_fpr,
      fpr.statut,
    ]
      .filter(Boolean)
      .some((value) => value.toLocaleLowerCase('fr-FR').includes(normalizedSearch)),
  )
  const selectedPdf = filteredFprs.find((fpr) => fpr.id === selectedPdfId)

  useEffect(() => {
    if (!openPendingTaskRequest?.fprId) return undefined

    const controller = new AbortController()
    let active = true
    async function openRequestedTask() {
      try {
        const response = await fetch(`/api/creation-fpr/${openPendingTaskRequest.fprId}`, {
          signal: controller.signal,
        })
        const result = await response.json()
        if (!response.ok) {
          throw new Error(result.detail || 'Impossible d’ouvrir cette action FPR.')
        }
        if (!active) return
        if (openPendingTaskRequest.action === 'preparation') {
          setPreparationFpr(result)
        } else {
          setSignatureFpr(result)
        }
        setSignatureError('')
        setCompletedTaskRequestId(openPendingTaskRequest.requestId)
      } catch (loadError) {
        if (active && loadError.name !== 'AbortError') {
          setSignatureError(
            loadError instanceof Error
              ? loadError.message
              : 'Une erreur inattendue s’est produite.',
          )
          setCompletedTaskRequestId(openPendingTaskRequest.requestId)
        }
      }
    }

    void openRequestedTask()
    return () => {
      active = false
      controller.abort()
    }
  }, [openPendingTaskRequest])

  function canCurrentUserSign(fpr) {
    if (fpr.statut_fpr === 'Refusée' || getSignatureSteps(fpr).some(step => step.signatures.some(s => fpr[s.statusName] === 'Non accordé'))) return false
    if (!fpr.preparation_rh_complete) return false
    const signatureSteps = getSignatureSteps(fpr)
    const nextStep = signatureSteps.find((step) => !isStepComplete(step, fpr))
    const signature = nextStep?.signatures.find((stepSignature) => stepSignature.role === user.role)
    if (!signature) return false
    return signature.role !== 'demandeur'
      || !fpr.compte_demandeur_id
      || String(fpr.compte_demandeur_id) === String(user.id)
  }

  function canCurrentUserPrepare(fpr) {
    const signatureSteps = getSignatureSteps(fpr)
    return user.role === 'rh'
      && !signatureSteps.some((step) => isStepComplete(step, fpr))
  }

  async function openRhPreparation(fprId) {
    setSignatureError('')
    setIsLoadingSignatureFpr(true)
    setPreparationFpr(null)
    setSignatureFpr(null)
    try {
      const response = await fetch(`/api/creation-fpr/${fprId}`)
      const result = await response.json()
      if (!response.ok) {
        throw new Error(result.detail || 'Impossible de charger la FPR à préparer.')
      }
      setPreparationFpr(result)
    } catch (loadError) {
      setSignatureError(
        loadError instanceof Error
          ? loadError.message
          : 'Une erreur inattendue s’est produite.',
      )
    } finally {
      setIsLoadingSignatureFpr(false)
    }
  }

  async function openSignature(fprId) {
    setSignatureError('')
    setIsLoadingSignatureFpr(true)
    setSignatureFpr(null)
    setPreparationFpr(null)
    try {
      const response = await fetch(`/api/creation-fpr/${fprId}`)
      const result = await response.json()
      if (!response.ok) {
        throw new Error(result.detail || 'Impossible de charger la FPR à signer.')
      }
      setSignatureFpr(result)
    } catch (loadError) {
      setSignatureError(
        loadError instanceof Error
          ? loadError.message
          : 'Une erreur inattendue s’est produite.',
      )
    } finally {
      setIsLoadingSignatureFpr(false)
    }
  }

  if (correction) return <CorrectionFpr fpr={correction} onClose={()=>setCorrection(null)} onSaved={data=>{onFprUpdated(data);setCorrection(null);onRefresh()}} />

  if (signatureFpr) {
    return (
      <FprSignatureWorkflow
        fpr={signatureFpr}
        user={user}
        onSaved={(updatedFpr) => {
          onFprUpdated(updatedFpr)
          setSignatureFpr(null)
        }}
        onClose={() => setSignatureFpr(null)}
      />
    )
  }

  return (
    <section className="fpr-list-section">
      <div className="fpr-list-heading">
        <div>
          <h2>Demandes enregistrées</h2>
          <p>Consultez toutes les FPR créées dans la base de données.</p>
        </div>
        <button className="fpr-refresh-button" type="button" onClick={onRefresh} disabled={isLoading}>
          <span aria-hidden="true">↻</span> Actualiser
        </button>
      </div>

      <label className="fpr-search">
        <span aria-hidden="true">⌕</span>
        <input
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
            setSelectedPdfId('')
          }}
          placeholder="Rechercher une FPR, un demandeur, un pôle…"
          aria-label="Rechercher dans les FPR"
        />
      </label>

      {error && (
        <div className="fpr-list-feedback fpr-list-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={onRetry}>Réessayer</button>
        </div>
      )}

      <div className="fpr-table-wrap">
        <table className="fpr-table">
          <thead>
            <tr>
              <th>Nom FPR</th>
              <th>Demandeur</th>
              <th>Pôle / fonction</th>
              <th>Date de demande</th>
              <th>Date d'embauche</th>
              <th>À recruter</th>
              <th>Validations</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td className="fpr-table-message" colSpan="8">Chargement des FPR…</td></tr>
            ) : filteredFprs.length > 0 ? (
              filteredFprs.map((fpr) => {
                const signatureSteps = getSignatureSteps(fpr)
                const nextStep = signatureSteps.find((step) => !isStepComplete(step, fpr))
                const canPrepare = canCurrentUserPrepare(fpr) && !fpr.preparation_rh_complete
                const canSign = canCurrentUserSign(fpr)
                const refused = fpr.statut_fpr === 'Refusée' || signatureSteps.some(step => step.signatures.some(s => fpr[s.statusName] === 'Non accordé'))
                const canCorrect = refused && (user.role === 'admin' || (user.role === 'demandeur' && fpr.compte_demandeur_id != null && String(fpr.compte_demandeur_id) === String(user.id)))
                return (
                <tr key={fpr.id}>
                  <td>
                    <span className="fpr-name-cell">{fpr.nom_fpr}</span>
                    <span className="fpr-status-cell">{refused ? 'Refusée' : fpr.statut_fpr || 'En cours'}</span>
                    {refused && <span className="fpr-secondary-cell">{fpr.motif_refus || 'En attente de correction'}</span>}
                  </td>
                  <td>{fpr.demandeur}</td>
                  <td>
                    <span>{fpr.pole || '—'}</span>
                    {fpr.fonction && <span className="fpr-secondary-cell">{fpr.fonction}</span>}
                  </td>
                  <td>{formatDate(fpr.date_demande)}</td>
                  <td>{formatDate(fpr.date_embauche)}</td>
                  <td>{fpr.nombre_a_recruter ?? '—'}</td>
                  <td>
                    <span>{signatureSteps.filter(step => step.signatures.some(s => fpr[s.statusName] === 'Accordé')).length}/{signatureSteps.length} validées</span>
                    {!refused && !fpr.signatures_complete && (
                      canPrepare ? (
                        <button
                          className="fpr-pending-action"
                          type="button"
                          onClick={() => openRhPreparation(fpr.id)}
                        >
                          Préparation RH à compléter
                        </button>
                      ) : canSign ? (
                        <button
                          className="fpr-pending-action"
                          type="button"
                          onClick={() => openSignature(fpr.id)}
                        >
                          Action attendue : {nextStep?.label || 'Validation'}
                        </button>
                      ) : (
                        <span className="fpr-secondary-cell">
                          {!fpr.preparation_rh_complete
                            ? 'En attente de préparation RH'
                            : `Action attendue : ${nextStep?.label || '—'}`}
                        </span>
                      )
                    )}
                  </td>
                  <td>
                    <div className="fpr-document-actions">
                      {!refused && !fpr.signatures_complete && (
                        canPrepare ? (
                          <button
                            className="fpr-document-preview-button"
                            type="button"
                            onClick={() => openRhPreparation(fpr.id)}
                          >
                            Compléter RH
                          </button>
                        ) : canCurrentUserPrepare(fpr) && fpr.preparation_rh_complete ? (
                          <button
                            className="fpr-document-preview-button"
                            type="button"
                            onClick={() => openRhPreparation(fpr.id)}
                          >
                            Modifier RH
                          </button>
                        ) : canSign ? (
                          <button
                            className="fpr-document-preview-button"
                            type="button"
                            onClick={() => openSignature(fpr.id)}
                          >
                            Signer
                          </button>
                        ) : (
                          <span className="fpr-document-pending">
                            En attente de la prochaine validation
                          </span>
                        ))}
                      {canCorrect ? <button type="button" className="fpr-document-preview-button" onClick={()=>setCorrection(fpr)}>Modifier</button> : <button
                        className="fpr-document-preview-button"
                        type="button"
                        aria-pressed={selectedPdfId === fpr.id}
                        onClick={() =>
                          setSelectedPdfId((currentId) => currentId === fpr.id ? '' : fpr.id)
                        }
                      >
                        {selectedPdfId === fpr.id ? 'Masquer' : 'Aperçu PDF'}
                      </button>}
                      {!refused && fpr.signatures_complete && (
                        <a
                          className="fpr-document-download-button"
                          href={`/api/creation-fpr/${fpr.id}/pdf`}
                          aria-label={`Télécharger le PDF signé ${fpr.nom_fpr}`}
                        >
                          Télécharger
                        </a>
                      )}
                    </div>
                  </td>
                </tr>
                )
              })
            ) : (
              <tr>
                <td className="fpr-table-message" colSpan="8">
                  {error
                    ? 'La liste est indisponible pour le moment.'
                    : fprs.length === 0
                      ? 'Aucune FPR enregistrée pour le moment.'
                      : 'Aucune FPR ne correspond à cette recherche.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {signatureError && <p className="fpr-list-feedback fpr-list-error" role="alert">{signatureError}</p>}
      {(isLoadingSignatureFpr || isLoadingRequestedTask) && (
        <p className="fpr-table-message" role="status">Chargement de la FPR demandée…</p>
      )}
      {preparationFpr && (
        <FprRhPreparation
          fpr={preparationFpr}
          onSaved={(updatedFpr) => {
            onFprUpdated(updatedFpr)
            setPreparationFpr(null)
          }}
          onClose={() => setPreparationFpr(null)}
        />
      )}

      {selectedPdf && (
        <section className="fpr-pdf-viewer" aria-label={`Aperçu PDF ${selectedPdf.nom_fpr}`}>
          <div className="fpr-pdf-viewer-heading">
            <div>
              <h3>Aperçu PDF — {selectedPdf.nom_fpr}</h3>
              <p>
                {selectedPdf.signatures_complete
                  ? 'Le document final est disponible.'
                  : 'Les signatures restantes apparaîtront dans le document dès leur validation.'}
              </p>
            </div>
            <div className="fpr-pdf-viewer-actions">
              {selectedPdf.signatures_complete && (
                <a
                  className="fpr-document-download-button"
                  href={`/api/creation-fpr/${selectedPdf.id}/pdf`}
                >
                  Télécharger le PDF
                </a>
              )}
              <button type="button" onClick={() => setSelectedPdfId('')}>
                Fermer
              </button>
            </div>
          </div>
          <PdfPages
            src={`/api/creation-fpr/${selectedPdf.id}/pdf?disposition=inline#view=Fit&page=1`}
            title={`Aperçu PDF de la FPR ${selectedPdf.nom_fpr}`}
          />
        </section>
      )}

      <div className="fpr-list-footer">
        <span>{filteredFprs.length} résultat{filteredFprs.length === 1 ? '' : 's'}</span>
      </div>
    </section>
  )
}

export default ListeFpr
