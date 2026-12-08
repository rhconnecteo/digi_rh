import { useCallback, useEffect, useMemo, useState } from 'react'
import { getApiErrorMessage, readJsonResponse } from '../../api'
import './TestOutilRetour.css'

const feedbackStatuses = ['Fonctionne', 'Ne fonctionne pas']

function displayName(collaborator) {
  return [collaborator.prenom, collaborator.nom].filter(Boolean).join(' ') || 'Nom indisponible'
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    cache: 'no-store',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  })
  const result = await readJsonResponse(response)
  if (!response.ok) {
    throw new Error(getApiErrorMessage(result.detail, 'La requête a échoué.'))
  }
  return result
}

function TestOutilRetour({requestedCollaboratorId,onRequestHandled}) {
  const [collaborators, setCollaborators] = useState([])
  const [search, setSearch] = useState('')
  const [page,setPage]=useState(1)
  const [filters, setFilters] = useState({matricule:'',fonction:'',rattachement:'',outil:'',ticket:''})
  const [selectedId, setSelectedId] = useState('')
  useEffect(()=>{
    if(requestedCollaboratorId){setSelectedId(requestedCollaboratorId);onRequestHandled?.()}
  },[requestedCollaboratorId,onRequestHandled])
  const [loading, setLoading] = useState(true)
  const [savingKey, setSavingKey] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadData = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true)
    setError('')
    try {
      const result = await requestJson('/api/test-outils')
      setCollaborators(result)
      return true
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Le chargement a échoué.')
      return false
    } finally {
      if (showLoading) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const normalize = value => String(value || '').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
  const visibleCollaborators = useMemo(() => {
    const match = (value, query) => normalize(value).includes(normalize(query.trim()))
    return collaborators.filter(c =>
      match(displayName(c)+' '+(c.login||'')+' '+(c.mail_connecteo||''),search) &&
      match(c.matricule,filters.matricule) &&
      (!filters.fonction || c.fonction === filters.fonction) &&
      (!filters.rattachement || c.rattachement === filters.rattachement) &&
      ((!filters.outil && !filters.ticket) || c.outils.some(t =>
        (!filters.outil || t.nom === filters.outil) && match(t.ticket,filters.ticket)))
    )
  }, [collaborators, search, filters])

  useEffect(()=>setPage(1),[search,filters])
  const currentPage=Math.min(page,Math.max(1,Math.ceil(visibleCollaborators.length/10)))
  const pageRows=visibleCollaborators.slice((currentPage-1)*10,currentPage*10)

  const selectedCollaborator = collaborators.find((item) => item.id === selectedId)

  function closeCollaboratorDialog() {
    setSelectedId('')
  }

  async function saveFeedback(key, url, feedback) {
    setSavingKey(key)
    setError('')
    setNotice('')
    try {
      await requestJson(url, {
        method: 'PUT',
        body: JSON.stringify(feedback),
      })
      window.dispatchEvent(new Event('fpr:tasks-changed'))
      setNotice('Le résultat de la vérification a été enregistré.')
      await loadData(false)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'L’enregistrement a échoué.')
    } finally {
      setSavingKey('')
    }
  }

  return (
    <main className="test-outil-page">
      <header className="test-outil-header">
        <div>
          <h1>Vérification des outils IT</h1>
          <p>
            Le responsable indiqué dans la FPR, ainsi que RH, IT et DIROP, peuvent signaler les problèmes
            rencontrés par les collaborateurs.
          </p>
        </div>
        <button
          className="test-outil-refresh"
          type="button"
          onClick={() => loadData()}
          disabled={loading}
        >
          Actualiser
        </button>
      </header>

      {error && <div className="test-outil-alert is-error" role="alert">{error}</div>}
      {notice && <div className="test-outil-alert is-success" role="status">{notice}</div>}

      <section className="test-outil-toolbar">
        <label>
          Nom, login ou adresse e-mail
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Rechercher un collaborateur…"
          />
        </label>
        <div className="test-outil-filters">
          {['matricule','ticket'].map(key=><label key={key}>{key==='ticket'?'Numéro de ticket':'Matricule'}<input value={filters[key]} onChange={e=>setFilters(p=>({...p,[key]:e.target.value}))} placeholder={key==='ticket'?'Rechercher un ticket':'Rechercher un matricule'}/></label>)}
          {['fonction','rattachement','outil'].map(key=><label key={key}>{key==='fonction'?'Fonction':key==='rattachement'?'Rattachement':'Outil'}<select value={filters[key]} onChange={e=>setFilters(p=>({...p,[key]:e.target.value}))}><option value="">Tous</option>{[...new Set(collaborators.flatMap(c=>key==='outil'?c.outils.map(t=>t.nom):[c[key]]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr')).map(v=><option key={v}>{v}</option>)}</select></label>)}
          <button type="button" onClick={()=>{setSearch('');setFilters({matricule:'',fonction:'',rattachement:'',outil:'',ticket:''})}}>Réinitialiser</button>
        </div>
        <span>{visibleCollaborators.length} collaborateur(s)</span>
      </section>

      {loading ? (
        <div className="test-outil-empty" role="status">Chargement des collaborateurs…</div>
      ) : visibleCollaborators.length ? (
        <div className="test-outil-table-wrap">
          <table className="test-outil-table">
            <thead>
              <tr>
                <th>Matricule</th>
                <th>Nom et prénoms</th>
                <th>Fonction</th>
                <th>Rattachement</th>
                <th>Pôle</th>
                <th>Login</th>
                <th>E-mail Connecteo</th>
                <th>Outils</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {pageRows.map((collaborator) => (
                <tr key={collaborator.id}>
                  <td>{collaborator.matricule || '—'}</td>
                  <td>{displayName(collaborator)}</td>
                  <td>{collaborator.fonction || '—'}</td>
                  <td>{collaborator.rattachement || '—'}</td>
                  <td>{collaborator.pole || '—'}</td>
                  <td>{collaborator.login || '—'}</td>
                  <td>{collaborator.mail_connecteo || '—'}</td>
                  <td>{collaborator.outils.length}</td>
                  <td>
                    <button
                      className="test-outil-open-button"
                      type="button"
                      onClick={() => setSelectedId(collaborator.id)}
                    >
                      Vérifier les outils
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination total={visibleCollaborators.length} page={currentPage} onChange={setPage}/>
        </div>
      ) : (
        <div className="test-outil-empty">
          {collaborators.length
            ? 'Aucun résultat pour cette recherche.'
            : 'Aucun collaborateur n’est accessible à votre compte.'}
        </div>
      )}

      {selectedCollaborator && (
        <div className="test-outil-dialog-backdrop">
          <section
            className="test-outil-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="test-outil-dialog-title"
          >
            <header className="test-outil-dialog-heading">
              <div>
                <span className="test-outil-matricule">
                  {selectedCollaborator.matricule || 'Sans matricule'}
                </span>
                <h2 id="test-outil-dialog-title">{displayName(selectedCollaborator)}</h2>
              </div>
              <button
                className="test-outil-dialog-close"
                type="button"
                autoFocus
                onClick={closeCollaboratorDialog}
                aria-label="Fermer les retours"
              >
                ×
              </button>
            </header>

            <div className="test-outil-profile-grid">
              <InfoField label="Matricule" value={selectedCollaborator.matricule} />
              <InfoField label="Nom et prénoms" value={displayName(selectedCollaborator)} />
              <InfoField label="Fonction" value={selectedCollaborator.fonction} />
              <InfoField label="Rattachement" value={selectedCollaborator.rattachement} />
              <InfoField label="Pôle" value={selectedCollaborator.pole} />
              <InfoField label="Login" value={selectedCollaborator.login} />
              <InfoField label="E-mail Connecteo" value={selectedCollaborator.mail_connecteo} />
            </div>

            <section className="test-outil-feedback-section">
              <div className="test-outil-section-heading">
                <div>
                  <h3>Retour sur l’e-mail Connecteo</h3>
                  <p>{selectedCollaborator.mail_connecteo || 'Aucune adresse Connecteo renseignée'}</p>
                </div>
              </div>
              <FeedbackEditor
                key={[
                  selectedCollaborator.id,
                  'mail',
                  selectedCollaborator.retour_mail_connecteo?.updated_at || 'new',
                  selectedCollaborator.retour_mail_connecteo?.statut || '',
                  selectedCollaborator.retour_mail_connecteo?.commentaire || '',
                ].join('-')}
                feedback={selectedCollaborator.retour_mail_connecteo}
                saving={savingKey === `${selectedCollaborator.id}-mail`}
                onSave={(payload) => saveFeedback(
                  `${selectedCollaborator.id}-mail`,
                  `/api/test-outils/${selectedCollaborator.id}/mail-connecteo`,
                  payload,
                )}
              />
            </section>

            <section className="test-outil-feedback-section">
              <div className="test-outil-section-heading">
                <div>
                  <h3>Outils attribués</h3>
                  <p>Un retour séparé peut être enregistré pour chaque outil.</p>
                </div>
              </div>
              {selectedCollaborator.outils.length ? (
                <div className="test-outil-tools">
                  {selectedCollaborator.outils.map((outil) => (
                    <article className="test-outil-card" key={outil.id}>
                      <div className="test-outil-card-heading">
                        <div>
                          <h4>{outil.nom}</h4>
                          <span>
                            {outil.ticket ? `Ticket : ${outil.ticket} · ` : ''}
                            Création : {outil.statut_creation}
                          </span>
                        </div>
                      </div>
                      <FeedbackEditor
                        key={[
                          outil.id,
                          outil.retour?.updated_at || 'new',
                          outil.retour?.statut || '',
                          outil.retour?.commentaire || '',
                        ].join('-')}
                        feedback={outil.retour}
                        saving={savingKey === outil.id}
                        onSave={(payload) => saveFeedback(
                          outil.id,
                          `/api/test-outils/${selectedCollaborator.id}/outils/${outil.id}`,
                          payload,
                        )}
                      />
                    </article>
                  ))}
                </div>
              ) : (
                <div className="test-outil-empty">
                  Aucun outil n’est encore associé au dossier IT de ce collaborateur.
                </div>
              )}
            </section>
          </section>
        </div>
      )}
    </main>
  )
}

function InfoField({ label, value }) {
  return (
    <div className="test-outil-info">
      <span>{label}</span>
      <strong>{value || '—'}</strong>
    </div>
  )
}

function FeedbackEditor({ feedback, saving, onSave }) {
  const [statut, setStatut] = useState(feedbackStatuses.includes(feedback?.statut) ? feedback.statut : '')
  const [commentaire, setCommentaire] = useState(feedback?.commentaire || '')

  function submitFeedback(event) {
    event.preventDefault()
    onSave({ statut, commentaire: commentaire.trim() || null })
  }

  return (
    <form className="test-outil-feedback-form" onSubmit={submitFeedback}>
      <label>
        État
        <select required value={statut} onChange={(event) => setStatut(event.target.value)}>
          <option value="" disabled>Sélectionner un état</option>
          {feedbackStatuses.map((status) => <option key={status}>{status}</option>)}
        </select>
      </label>
      <label className="test-outil-comment-field">
        Commentaire
        <textarea
          value={commentaire}
          onChange={(event) => setCommentaire(event.target.value)}
          maxLength="3000"
          rows="2"
          placeholder="Ex. S3 ne fonctionne pas encore pour ce collaborateur."
        />
      </label>
      <button className="test-outil-save" type="submit" disabled={saving}>
        {saving ? 'Enregistrement…' : 'Enregistrer le résultat'}
      </button>
    </form>
  )
}

export default TestOutilRetour

function Pagination({total,page,onChange}) {
 const pages=Math.max(1,Math.ceil(total/10)); const current=Math.min(page,pages);
 return <nav className="welcome-pagination" aria-label="Pagination des collaborateurs"><span>{total?((current-1)*10+1)+'–'+Math.min(current*10,total):'0'} sur {total} collaborateurs</span><button type="button" disabled={current<=1} onClick={()=>onChange(current-1)}>‹ Précédent</button><span>Page {current} / {pages}</span><button type="button" disabled={current>=pages} onClick={()=>onChange(current+1)}>Suivant ›</button></nav>
}
