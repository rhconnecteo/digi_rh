import { useSessionState } from '../../useSessionState'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { getApiErrorMessage, readJsonResponse } from '../../api'
import './OutilsIT.css'

const today = () => {
  const date = new Date()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function toolDeadline(value, days=15) {
  if (!value) return ''
  const d = new Date(value+'T00:00:00Z')
  if (Number.isNaN(d.getTime())) return ''
  for(let n=0;n<days;) {d.setUTCDate(d.getUTCDate()+1);if(d.getUTCDay()!==0 && d.getUTCDay()!==6)n++}
  return d.toISOString().slice(0,10)
}
function formatDate(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('fr-FR').format(new Date(`${value}T00:00:00`))
}

function displayName(collaborator) {
  return [collaborator.prenom, collaborator.nom].filter(Boolean).join(' ') || 'Nom indisponible'
}

function makeToolDraft(tool = {}) {
  return {
    key: tool.id || `${Date.now()}-${Math.random()}`,
    outil_id: tool.outil_id ? String(tool.outil_id) : '',
    ticket: tool.ticket || '',
    statut: tool.statut || 'En cours',
    date_debut: tool.date_debut || today(),
    date_fin: tool.date_fin || '',
  }
}

function makeDossierForm(collaborator) {
  const dossier = collaborator?.dossier
  return {
    collaboratorId: collaborator?.id || '',
    dateCreation: dossier?.date_creation || today(),
    deadline: toolDeadline(collaborator?.date_embauche),
    skipTools: Boolean(dossier?.ne_pas_creer_outils),
    toolRows: (dossier?.outils || []).map((tool) => makeToolDraft(tool)),
  }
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
  const result = response.status === 204 ? null : await readJsonResponse(response)
  if (!response.ok) {
    throw new Error(getApiErrorMessage(result.detail, 'La requête a échoué.'))
  }
  return result
}

function OutilsIT() {
  const [collaborators, setCollaborators] = useState([])
  const [catalog, setCatalog] = useState([])
  const [activeTab, setActiveTab] = useSessionState('it-tab','dossier')
  const [selectedId, setSelectedId] = useState('')
  const [isDossierDialogOpen, setIsDossierDialogOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [functionFilter,setFunctionFilter]=useState('')
  const [poleFilter,setPoleFilter]=useState('')
  const [dossierFilter,setDossierFilter]=useState('')
  const [resultFilter,setResultFilter]=useState('')
  const [page,setPage]=useState(1)
  const [dashboardPage,setDashboardPage]=useState(1)
  const [formState, setFormState] = useState(null)
  const [newToolName, setNewToolName] = useState('')
  const [editingCatalogTool, setEditingCatalogTool] = useState(null)
  const [catalogToolPendingDeletion, setCatalogToolPendingDeletion] = useState(null)
  const [toolPendingRemoval, setToolPendingRemoval] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [catalogSaving, setCatalogSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [collaboratorResponse, catalogResponse] = await Promise.all([
        requestJson('/api/outils-it'),
        requestJson('/api/outils-it/catalogue'),
      ])
      setCollaborators(collaboratorResponse)
      setCatalog(catalogResponse)
      setSelectedId((current) => (
        current && collaboratorResponse.some((item) => item.id === current)
          ? current
          : ''
      ))
      return true
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Le chargement a échoué.')
      return false
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const selectedCollaborator = collaborators.find((item) => item.id === selectedId)
  const dossierForm = formState?.collaboratorId === selectedId
    ? formState
    : makeDossierForm(selectedCollaborator)

  function updateDossierForm(patch) {
    setFormState({ ...dossierForm, ...patch })
  }

  const dossierStatus = item => item.inapte ? 'Inapte' : item.dossier?.etat || 'En cours'
  const resultStatus = item => item.inapte ? '—' : item.dossier?.statut_suivi || 'En cours'
  const filteredCollaborators = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('fr')
    return collaborators.filter(item =>
      (!poleFilter || item.pole === poleFilter) &&
      (!functionFilter || item.fonction === functionFilter) &&
      (!dossierFilter || dossierStatus(item) === dossierFilter) &&
      (!resultFilter || resultStatus(item) === resultFilter) &&
      (!query || [item.matricule,item.nom,item.prenom,item.login,item.mail_cnto].some(v=>String(v||'').toLocaleLowerCase('fr').includes(query))))
  }, [collaborators,search,dossierFilter,resultFilter,functionFilter,poleFilter])
  useEffect(()=>{setPage(1);setDashboardPage(1)},[search,dossierFilter,resultFilter,functionFilter,poleFilter])
  const currentPage=Math.min(page,Math.max(1,Math.ceil(filteredCollaborators.length/10)))
  const pageRows=filteredCollaborators.slice((currentPage-1)*10,currentPage*10)
  const currentDashboardPage=Math.min(dashboardPage,Math.max(1,Math.ceil(filteredCollaborators.length/10)))
  const poles=[...new Set(collaborators.map(c=>c.pole).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'))
  const functions=[...new Set(collaborators.map(c=>c.fonction).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'))
  const filters = <div className="it-filterbar">
    <label className="it-filter-search"><span>Collaborateur</span><div className="it-search-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></svg><input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Matricule, nom, login, e-mail"/></div></label>
    <label><span>Pôle</span><select value={poleFilter} onChange={e=>setPoleFilter(e.target.value)}><option value="">Tous les pôles</option>{poles.map(v=><option key={v}>{v}</option>)}</select></label>
    <label><span>Fonction</span><select value={functionFilter} onChange={e=>setFunctionFilter(e.target.value)}><option value="">Toutes les fonctions</option>{functions.map(v=><option key={v}>{v}</option>)}</select></label>
    <label><span>État du dossier</span><select value={dossierFilter} onChange={e=>setDossierFilter(e.target.value)}><option value="">Tous les dossiers</option>{['Inapte','En cours','Terminé'].map(v=><option key={v}>{v}</option>)}</select></label>
    <label><span>Résultat</span><select value={resultFilter} onChange={e=>setResultFilter(e.target.value)}><option value="">Tous les résultats</option>{['En cours','Respecté','Non respecté'].map(v=><option key={v}>{v}</option>)}</select></label>
    <button className="it-filter-reset" type="button" title="Réinitialiser les filtres" aria-label="Réinitialiser les filtres" disabled={!search&&!poleFilter&&!functionFilter&&!dossierFilter&&!resultFilter} onClick={()=>{setSearch('');setPoleFilter('');setFunctionFilter('');setDossierFilter('');setResultFilter('')}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 1 3 6.7M3 12V5m0 7h7"/></svg></button>
  </div>
  const dossiers = useMemo(
    () => collaborators.filter((item) => item.dossier),
    [collaborators],
  )

  const metrics = useMemo(() => {
    const people = [0,0,0,0], tools = [0,0,0,0], compliance = [0,0,0], months = {}
    for (const item of collaborators) {
      if (item.inapte) continue
      const rows = item.dossier?.outils || []
      const deadline = toolDeadline(item.date_embauche)
      const late = Boolean(deadline && deadline < today())
      const completed = item.dossier?.ne_pas_creer_outils || (rows.length > 0 && rows.every(t => t.statut === 'Terminé'))
      people[completed ? 0 : rows.length ? 1 : 3]++
      if (!item.dossier?.ne_pas_creer_outils && deadline) {
        const finished = rows.length > 0 && rows.every(t => t.statut === 'Terminé' && t.date_fin)
        compliance[item.dossier?.statut_suivi === "Respecté" ? 0 : item.dossier?.statut_suivi === "Non respecté" ? 1 : 2]++
      }
      for (const t of rows) {const limit=toolDeadline(t.date_debut,5);const overdue=limit && (t.date_fin || today())>limit;tools[overdue ? 2 : t.statut === 'Terminé' ? 0 : t.date_debut ? 1 : 3]++}
      const month = item.date_embauche?.slice(0,7) || 'Sans date'
      const m = months[month] ||= {people:0,tools:0}
      m.people++; m.tools += rows.length
    }
    return {people,tools,compliance,months:Object.entries(months).sort(([a],[b])=>a.localeCompare(b)),total:collaborators.length}
  }, [collaborators])

  function updateToolRow(key, field, value) {
    const updatedRows = dossierForm.toolRows.map((row) => {
      if (row.key !== key) return row
      const next = { ...row, [field]: value }
      if (field === 'statut') {
        next.date_fin = value === 'Terminé' ? (row.date_fin || today()) : ''
      }
      return next
    })
    updateDossierForm({ toolRows: updatedRows })
  }

  function confirmToolRemoval() {
    if (!toolPendingRemoval) return
    updateDossierForm({
      toolRows: dossierForm.toolRows.filter((item) => item.key !== toolPendingRemoval.key),
    })
    setToolPendingRemoval(null)
  }

  async function saveDossier(event) {
    event.preventDefault()
    if (!selectedCollaborator || selectedCollaborator.inapte) {
      setError('Sélectionnez un collaborateur avant d’enregistrer.')
      return
    }
    if (!dossierForm.dateCreation) {
      setError('La date de création est obligatoire.')
      return
    }

    const selectedTools = dossierForm.skipTools
      ? []
      : dossierForm.toolRows.filter((tool) => tool.outil_id)
    if (!dossierForm.skipTools && dossierForm.toolRows.some((tool) => !tool.outil_id)) {
      setError('Sélectionnez un outil ou supprimez la ligne vide.')
      return
    }
    if (new Set(selectedTools.map((tool) => tool.outil_id)).size !== selectedTools.length) {
      setError('Un outil ne peut apparaître qu’une seule fois dans le dossier.')
      return
    }

    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch(`/api/outils-it/collaborateurs/${selectedCollaborator.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date_creation: dossierForm.dateCreation,
          date_deadline: dossierForm.deadline || null,
          ne_pas_creer_outils: dossierForm.skipTools,
          outils: selectedTools.map((tool) => ({
            outil_id: Number(tool.outil_id),
            ticket: tool.ticket.trim() || null,
            statut: tool.statut,
            date_debut: tool.date_debut || null,
            date_fin: tool.date_fin || null,
          })),
        }),
      })
      if (!response.ok) {
        const result = await readJsonResponse(response)
        throw new Error(getApiErrorMessage(result.detail, 'L’enregistrement du dossier a échoué.'))
      }
      setNotice('Le dossier IT a été enregistré.')
      window.dispatchEvent(new Event('fpr:tasks-changed'))
      await loadData()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'L’enregistrement a échoué.')
    } finally {
      setSaving(false)
    }
  }

  async function addCatalogTool(event) {
    event.preventDefault()
    const nom = newToolName.trim()
    if (!nom) return
    setCatalogSaving(true)
    setError('')
    setNotice('')
    try {
      await requestJson('/api/outils-it/catalogue', {
        method: 'POST',
        body: JSON.stringify({ nom }),
      })
      setNewToolName('')
      if (await loadData()) setNotice('L’outil a été ajouté au catalogue.')
    } catch (catalogError) {
      setError(catalogError instanceof Error ? catalogError.message : 'L’ajout de l’outil a échoué.')
    } finally {
      setCatalogSaving(false)
    }
  }

  function startCatalogEdit(tool) {
    setEditingCatalogTool({ id: tool.id, nom: tool.nom })
    setError('')
    setNotice('')
  }

  async function saveCatalogTool(event) {
    event.preventDefault()
    if (!editingCatalogTool) return
    const nom = editingCatalogTool.nom.trim()
    if (!nom) {
      setError('Le nom de l’outil est obligatoire.')
      return
    }

    setCatalogSaving(true)
    setError('')
    setNotice('')
    try {
      await requestJson(`/api/outils-it/catalogue/${editingCatalogTool.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ nom }),
      })
      setEditingCatalogTool(null)
      if (await loadData()) setNotice('Le nom de l’outil a été mis à jour.')
    } catch (catalogError) {
      setError(catalogError instanceof Error ? catalogError.message : 'La mise à jour a échoué.')
    } finally {
      setCatalogSaving(false)
    }
  }

  async function toggleCatalogTool(tool) {
    setError('')
    setNotice('')
    setCatalogSaving(true)
    try {
      await requestJson(`/api/outils-it/catalogue/${tool.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ actif: !tool.actif }),
      })
      if (await loadData()) {
        setNotice(`L’outil « ${tool.nom} » a été ${tool.actif ? 'désactivé' : 'réactivé'}.`)
      }
    } catch (catalogError) {
      setError(catalogError instanceof Error ? catalogError.message : 'La mise à jour a échoué.')
    } finally {
      setCatalogSaving(false)
    }
  }

  async function deleteCatalogTool() {
    if (!catalogToolPendingDeletion) return
    setCatalogSaving(true)
    setError('')
    setNotice('')
    try {
      await requestJson(`/api/outils-it/catalogue/${catalogToolPendingDeletion.id}`, {
        method: 'DELETE',
      })
      const deletedName = catalogToolPendingDeletion.nom
      setCatalogToolPendingDeletion(null)
      if (await loadData()) setNotice(`L’outil « ${deletedName} » a été supprimé du catalogue.`)
    } catch (catalogError) {
      setCatalogToolPendingDeletion(null)
      setError(catalogError instanceof Error ? catalogError.message : 'La suppression a échoué.')
    } finally {
      setCatalogSaving(false)
    }
  }

  function openDossier(collaborator) {
    if (collaborator.inapte) return
    setSelectedId(collaborator.id)
    setFormState(null)
    setIsDossierDialogOpen(true)
    setActiveTab('dossier')
    setError('')
    setNotice('')
  }

  function closeDossierDialog() {
    setIsDossierDialogOpen(false)
    setSelectedId('')
    setFormState(null)
  }

  return (
    <main className="outils-it-page">
      <header className="outils-it-header">
        <div>
          <h1>Gestion des accès et outils IT</h1>
          <p className="outils-it-subtitle">
            Attribuez les outils, suivez les tickets et contrôlez les délais de création.
          </p>
        </div>
        <button className="outils-it-refresh" type="button" onClick={loadData} disabled={loading}>
          Actualiser
        </button>
      </header>

      <nav className="outils-it-tabs" aria-label="Sections Création Outils">
        <button
          className={activeTab === 'dossier' ? 'is-active' : ''}
          type="button"
          onClick={() => setActiveTab('dossier')}
        >
          Dossier IT
        </button>
        <button
          className={activeTab === 'dashboard' ? 'is-active' : ''}
          type="button"
          onClick={() => setActiveTab('dashboard')}
        >
          Tableau de bord
        </button>
        <button
          className={activeTab === 'catalog' ? 'is-active' : ''}
          type="button"
          onClick={() => setActiveTab('catalog')}
        >
          Catalogue des outils
        </button>
      </nav>

      {error && <div className="outils-it-alert is-error" role="alert">{error}</div>}
      {notice && <div className="outils-it-alert is-success" role="status">{notice}</div>}

      {loading ? (
        <div className="outils-it-loading" role="status">Chargement des données IT…</div>
      ) : activeTab === 'dossier' ? (
        <>
          <section className="outils-it-panel">
            <div className="outils-it-panel-heading">
              <div>
                <h2>Collaborateurs</h2>
                <p>Sélectionnez une fiche pour créer ou modifier son suivi IT.</p>
              </div>
              <span className="outils-it-count">{filteredCollaborators.length} collaborateur(s)</span>
            </div>
            {filters}
            <div className="outils-it-table-wrap">
              <table className="outils-it-table">
                <thead>
                  <tr>
                    <th>Matricule</th>
                    <th>Collaborateur</th>
                    <th>Fonction / pôle</th>
                    <th>Date d’embauche</th>
                    <th>Login</th>
                    <th>E-mail Connecteo</th>
                    <th>Dossier</th><th>Résultat</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((item) => (
                    <tr key={item.id}>
                      <td>{item.matricule || '—'}</td>
                      <td>{displayName(item)}</td>
                      <td>{[item.fonction, item.pole].filter(Boolean).join(' · ') || '—'}</td>
                      <td>{formatDate(item.date_embauche)}</td>
                      <td>{item.login || '—'}</td>
                      <td>{item.mail_cnto || '—'}</td>
                      <td>
                        {item.inapte ? <span className="outils-it-status is-late">Inapte</span> : item.dossier ? (
                          <span className={`outils-it-status ${item.dossier?.etat === 'Terminé' ? 'is-done' : ''}`}>
                            {item.dossier?.etat || "En attente d’attribution"}
                          </span>
                        ) : (
                          <span className="outils-it-status is-new">En cours</span>
                        )}
                      </td>
                      <td><span className={`outils-it-status ${resultStatus(item)==='Respecté'?'is-done':resultStatus(item)==='Non respecté'?'is-late':''}`}>{resultStatus(item)}</span></td>
                      <td>
                        <button
                          className="outils-it-open-button"
                          type="button"
                          disabled={item.inapte} onClick={() => openDossier(item)}
                        >
                          Gérer les outils
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!filteredCollaborators.length && (
                    <tr>
                      <td className="outils-it-table-empty" colSpan="9">
                        {collaborators.length
                          ? 'Aucun résultat pour cette recherche.'
                          : 'Aucun collaborateur n’est disponible.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
          <Pagination total={filteredCollaborators.length} page={currentDashboardPage} onChange={setDashboardPage}/>
            </div>
          </section>

          {selectedCollaborator && isDossierDialogOpen ? (
            <div className="outils-it-dossier-backdrop">
              <section
                className="outils-it-dossier-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="outils-it-dossier-title"
              >
              <header className="outils-it-dialog-heading">
                <div>
                  <h2 id="outils-it-dossier-title">Gérer les outils — {displayName(selectedCollaborator)}</h2>
                  <p>{selectedCollaborator.matricule || 'Sans matricule'} · Fiche de suivi IT</p>
                </div>
                <button
                  className="outils-it-dialog-close"
                  type="button"
                  autoFocus
                  onClick={closeDossierDialog}
                  aria-label="Fermer le dossier IT"
                >
                  ×
                </button>
              </header>
            <form className="outils-it-form" onSubmit={saveDossier}>
              <div className="outils-it-profile-grid">
                <InfoField label="Matricule" value={selectedCollaborator.matricule} />
                <InfoField label="Nom et prénoms" value={displayName(selectedCollaborator)} />
                <InfoField label="Fonction" value={selectedCollaborator.fonction} />
                <InfoField label="Pôle" value={selectedCollaborator.pole} />
                <InfoField label="Date d’embauche" value={formatDate(selectedCollaborator.date_embauche)} />
                <InfoField label="Login" value={selectedCollaborator.login} />
                <InfoField label="E-mail Connecteo" value={selectedCollaborator.mail_cnto} />
              </div>

              <div className="outils-it-date-grid">
                <label>
                  Date de création du dossier
                  <input
                    type="date"
                    value={dossierForm.dateCreation}
                    onChange={(event) => updateDossierForm({ dateCreation: event.target.value })}
                    required
                  />
                </label>
                <label>
                  Échéance (embauche + 15 jours ouvrables)
                  <input
                    type="date"
                    value={dossierForm.deadline}
                    readOnly
                  />
                </label>
              </div>

              <label className="outils-it-skip-option">
                <input
                  type="checkbox"
                  checked={dossierForm.skipTools}
                  onChange={(event) => updateDossierForm({ skipTools: event.target.checked })}
                />
                Aucun outil à créer pour ce collaborateur
              </label>

              <div className="outils-it-tools-heading">
                <div>
                  <h3>Outils et demandes d’accès</h3>
                  <p>Suivez le ticket, le démarrage et le statut de chaque outil.</p>
                </div>
                <button
                  className="outils-it-secondary-button"
                  type="button"
                  disabled={dossierForm.skipTools}
                  onClick={() => updateDossierForm({
                    toolRows: [...dossierForm.toolRows, makeToolDraft()],
                  })}
                >
                  + Ajouter un outil
                </button>
              </div>

              {dossierForm.toolRows.length === 0 ? (
                <div className="outils-it-empty">
                  {dossierForm.skipTools ? 'Aucun outil n’est à créer.' : 'Aucun outil ajouté à ce dossier.'}
                </div>
              ) : (
                <div className="outils-it-tool-list">
                  {dossierForm.toolRows.map((row) => {
                    const selectedToolIds = dossierForm.toolRows
                      .filter((item) => item.key !== row.key)
                      .map((item) => item.outil_id)
                    return (
                      <article className="outils-it-tool-card" key={row.key}>
                        <label className="tool-name-field">
                          Outil
                          <select
                            value={row.outil_id}
                            disabled={dossierForm.skipTools}
                            onChange={(event) => updateToolRow(row.key, 'outil_id', event.target.value)}
                            required={!dossierForm.skipTools}
                          >
                            <option value="">Sélectionner un outil</option>
                            {catalog.filter((tool) => tool.actif || String(tool.id) === row.outil_id).map((tool) => (
                              <option
                                key={tool.id}
                                value={tool.id}
                                disabled={selectedToolIds.includes(String(tool.id))}
                              >
                                {tool.nom}{tool.actif ? '' : ' (désactivé)'}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Ticket
                          <input
                            value={row.ticket}
                            disabled={dossierForm.skipTools}
                            onChange={(event) => updateToolRow(row.key, 'ticket', event.target.value)}
                            placeholder="Numéro ou lien du ticket"
                          />
                        </label>
                        <label>
                          Statut
                          <select
                            value={row.statut}
                            disabled={dossierForm.skipTools}
                            onChange={(event) => updateToolRow(row.key, 'statut', event.target.value)}
                          >
                            <option>En cours</option>
                            <option>Terminé</option>
                          </select>
                        </label>
                        <label>
                          Date de début
                          <input
                            type="date"
                            value={row.date_debut}
                            disabled={dossierForm.skipTools}
                            onChange={(event) => updateToolRow(row.key, 'date_debut', event.target.value)}
                          />
                        </label>
                        <label>
                          Date de fin
                          <input
                            type="date"
                            value={row.date_fin}
                            disabled={dossierForm.skipTools || row.statut !== 'Terminé'}
                            onChange={(event) => updateToolRow(row.key, 'date_fin', event.target.value)}
                          />
                        </label>
                        {row.statut !== 'Terminé' && <button
                          className="outils-it-remove-button"
                          type="button"
                          aria-label={`Supprimer ${row.outil_id ? 'cet outil' : 'cette ligne'}`}
                          disabled={dossierForm.skipTools}
                          onClick={() => setToolPendingRemoval(row)}
                        >
                          Retirer
                        </button>}
                      </article>
                    )
                  })}
                </div>
              )}

              <div className="outils-it-form-footer">
                {selectedCollaborator.dossier?.date_fin && (
                  <span>Date de fin : {formatDate(selectedCollaborator.dossier.date_fin)}</span>
                )}
                <button className="outils-it-primary-button" type="submit" disabled={saving}>
                  {saving ? 'Enregistrement…' : 'Enregistrer le dossier'}
                </button>
              </div>
            </form>
              </section>
            </div>
          ) : null}
        </>
      ) : activeTab === 'dashboard' ? (
        <section className="outils-it-dashboard">
          <div className="outils-it-metrics">
            <MetricCard label="Collaborateurs concernés" value={metrics.total} />
            <MetricCard label="Création en cours" value={metrics.people[1]} />
            <MetricCard label="Dossiers finalisés" value={metrics.people[0]} />
            <MetricCard label="Dossiers non respectés" value={metrics.compliance[1]} isWarning />
            <MetricCard label="En attente d’attribution" value={metrics.people[3]} />
          </div>
          <ITCharts metrics={metrics} />
          <div className="outils-it-panel">
            <div className="outils-it-panel-heading">
              <div>
                <h2>Suivi des dossiers</h2>
                <p>Ouvrez un dossier pour modifier ses demandes d’outils.</p>
              </div>
            </div>
            {filters}
            <div className="outils-it-table-wrap">
              <table className="outils-it-table">
                <thead>
                  <tr>
                    <th>Matricule</th>
                    <th>Collaborateur</th>
                    <th>Fonction / pôle</th>
                    <th>Login</th>
                    <th>Date d’embauche</th>
                    <th>Date limite</th>
                    <th>Outils créés</th>
                    <th>État</th>
                    <th>Suivi</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filteredCollaborators.slice((currentDashboardPage-1)*10,currentDashboardPage*10).map((item) => (
                    <tr key={item.id}>
                      <td>{item.matricule || '—'}</td>
                      <td>{displayName(item)}</td>
                      <td>{[item.fonction, item.pole].filter(Boolean).join(' · ') || '—'}</td>
                      <td>{item.login || '—'}</td>
                      <td>{formatDate(item.date_embauche)}</td>
                      <td>{formatDate(toolDeadline(item.date_embauche))}</td>
                      <td>{(item.dossier?.outils || []).filter(tool=>tool.statut==='Terminé').length}/{item.dossier?.outils?.length || 0}</td>
                      <td>
                        <span className={`outils-it-status ${item.dossier?.etat === 'Terminé' ? 'is-done' : ''}`}>
                          {dossierStatus(item)}
                        </span>
                      </td>
                      <td><span className={`outils-it-status ${item.dossier?.statut_suivi==='Respecté'?'is-done':item.dossier?.statut_suivi==='Non respecté'?'is-late':''}`}>{resultStatus(item)}</span></td>
                      <td>
                        <button className="outils-it-link-button" type="button" onClick={() => openDossier(item)}>
                          Ouvrir
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!filteredCollaborators.length && (
                    <tr><td className="outils-it-table-empty" colSpan="10">Aucun dossier IT n’a encore été créé.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            {dossiers.length > 0 && (
              <div className="outils-it-detail-list">
                <h3>Détail des outils</h3>
                {dossiers.flatMap((item) => item.dossier.outils.map((tool) => (
                  <div className="outils-it-detail-row" key={`${item.id}-${tool.id}`}>
                    <strong>{tool.nom}</strong>
                    <span>{displayName(item)} · {item.matricule || 'Sans matricule'}</span>
                    <span>Ticket : {tool.ticket || '—'}</span>
                    <span>{tool.statut}</span>
                    <span>{formatDate(tool.date_debut)} → {formatDate(tool.date_fin)} · Échéance : {formatDate(toolDeadline(tool.date_debut,5))} · {tool.date_debut ? ((tool.date_fin || today()) > toolDeadline(tool.date_debut,5) ? 'Non respecté' : tool.date_fin ? 'Respecté' : 'En cours') : 'Non démarré'}</span>
                  </div>
                )))}
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="outils-it-panel">
          <div className="outils-it-panel-heading">
            <div>
              <h2>Catalogue des outils</h2>
              <p>Ajoutez, modifiez, désactivez ou supprimez les outils disponibles pour les dossiers IT.</p>
            </div>
          </div>
          <form className="outils-it-catalog-form" onSubmit={addCatalogTool}>
            <label>
              Nom du nouvel outil
              <input
                value={newToolName}
                onChange={(event) => setNewToolName(event.target.value)}
                maxLength="200"
                placeholder="Ex. Gestionnaire de mots de passe"
                required
              />
            </label>
            <button className="outils-it-primary-button" type="submit" disabled={catalogSaving}>
              Ajouter au catalogue
            </button>
          </form>
          <div className="outils-it-catalog-grid">
            {catalog.map((tool) => (
              <article className={`outils-it-catalog-card ${tool.actif ? '' : 'is-disabled'}`} key={tool.id}>
                {editingCatalogTool?.id === tool.id ? (
                  <form className="outils-it-catalog-edit-form" onSubmit={saveCatalogTool}>
                    <label>
                      Nom de l’outil
                      <input
                        autoFocus
                        value={editingCatalogTool.nom}
                        onChange={(event) => setEditingCatalogTool({
                          ...editingCatalogTool,
                          nom: event.target.value,
                        })}
                        maxLength="200"
                        required
                      />
                    </label>
                    <div className="outils-it-catalog-actions">
                      <button
                        className="outils-it-secondary-button"
                        type="button"
                        disabled={catalogSaving}
                        onClick={() => setEditingCatalogTool(null)}
                      >
                        Annuler
                      </button>
                      <button className="outils-it-primary-button" type="submit" disabled={catalogSaving}>
                        Enregistrer
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="outils-it-catalog-card-info">
                      <span>{tool.nom}</span>
                      <span className={`outils-it-catalog-status ${tool.actif ? '' : 'is-disabled'}`}>
                        {tool.actif ? 'Actif' : 'Désactivé'}
                      </span>
                    </div>
                    <div className="outils-it-catalog-actions">
                      <button
                        className="outils-it-link-button"
                        type="button"
                        disabled={catalogSaving}
                        onClick={() => startCatalogEdit(tool)}
                      >
                        Modifier
                      </button>
                      <button
                        className="outils-it-link-button"
                        type="button"
                        disabled={catalogSaving}
                        onClick={() => toggleCatalogTool(tool)}
                      >
                        {tool.actif ? 'Désactiver' : 'Réactiver'}
                      </button>
                      <button
                        className="outils-it-link-button is-danger"
                        type="button"
                        disabled={catalogSaving}
                        onClick={() => setCatalogToolPendingDeletion(tool)}
                      >
                        Supprimer
                      </button>
                    </div>
                  </>
                )}
              </article>
            ))}
          </div>
        </section>
      )}
      {catalogToolPendingDeletion && (
        <div className="outils-it-confirm-backdrop">
          <section
            className="outils-it-confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="outils-it-catalog-confirm-title"
            aria-describedby="outils-it-catalog-confirm-description"
          >
            <h2 id="outils-it-catalog-confirm-title">Supprimer cet outil ?</h2>
            <p id="outils-it-catalog-confirm-description">
              L’outil « {catalogToolPendingDeletion.nom} » sera supprimé du catalogue. S’il est déjà utilisé
              dans un dossier IT, il faudra le désactiver pour préserver l’historique.
            </p>
            <div className="outils-it-confirm-actions">
              <button
                className="outils-it-secondary-button"
                type="button"
                autoFocus
                disabled={catalogSaving}
                onClick={() => setCatalogToolPendingDeletion(null)}
              >
                Annuler
              </button>
              <button
                className="outils-it-danger-button"
                type="button"
                disabled={catalogSaving}
                onClick={deleteCatalogTool}
              >
                Supprimer l’outil
              </button>
            </div>
          </section>
        </div>
      )}
      {toolPendingRemoval && (
        <div className="outils-it-confirm-backdrop">
          <section
            className="outils-it-confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="outils-it-confirm-title"
            aria-describedby="outils-it-confirm-description"
          >
            <h2 id="outils-it-confirm-title">Confirmer le retrait</h2>
            <p id="outils-it-confirm-description">
              Retirer « {catalog.find((tool) => String(tool.id) === toolPendingRemoval.outil_id)?.nom || 'cet outil'} »
              de ce dossier ? Le changement sera appliqué à l’enregistrement.
            </p>
            <div className="outils-it-confirm-actions">
              <button
                className="outils-it-secondary-button"
                type="button"
                autoFocus
                onClick={() => setToolPendingRemoval(null)}
              >
                Annuler
              </button>
              <button
                className="outils-it-danger-button"
                type="button"
                onClick={confirmToolRemoval}
              >
                Confirmer le retrait
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}

function InfoField({ label, value }) {
  return (
    <div className="outils-it-info-field">
      <span>{label}</span>
      <strong>{value || '—'}</strong>
    </div>
  )
}

function MetricCard({ label, value, isWarning = false }) {
  return (
    <article className={`outils-it-metric-card ${isWarning ? 'is-warning' : ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  )
}

const IT_COLORS = ['#168b70','#e5ae43','#d75b58','#a0aeb9']
const IT_LABELS = ['Finalisés','En cours','Délai dépassé','Non démarrés']
function ITDistribution({title,values,donut=false,customLabels,colors=IT_COLORS,centerLabel='Outils attribués'}) {
  const labels = customLabels || (donut ? IT_LABELS : ["Dossiers finalisés","Création en cours","Délai dépassé","En attente d’attribution"])
  const total = values.reduce((a,b)=>a+b,0)
  let offset = 0
  const stops = values.map((v,i)=>{const start=offset;offset+=total?v/total*100:0;return colors[i]+' '+start+'% '+offset+'%'})
  return <article className="it-chart-card"><h3>{title}</h3><div className="it-distribution"><div className={'it-pie '+(donut?'it-donut':'')} role="img" aria-label={labels.map((l,i)=>l+': '+values[i]).join(', ')} style={{background:total?'conic-gradient('+stops.join(',')+')':'#e7eeeb'}}>{donut&&<div><strong>{total}</strong><small>{centerLabel}</small></div>}</div><div className="it-legend">{values.map((v,i)=><div key={i}><i style={{background:colors[i]}}/><span>{labels[i]}</span><b>{v}</b><small>{total?Math.round(v/total*100):0}%</small></div>)}</div></div></article>
}
function ITCharts({metrics}) {
  const max = Math.max(1,...metrics.months.flatMap(([,m])=>[m.people,m.tools]))
  return <div className="it-charts"><article className="it-chart-card it-monthly"><h3>Évolution mensuelle des besoins IT</h3><p>Par mois d’embauche · outils attribués</p><div className="it-bar-key"><span>● Collaborateurs</span><span>● Outils à créer (attribués)</span></div><div className="it-bars">{metrics.months.map(([month,m])=><div className="it-month" key={month}><div className="it-bar-pair">{[m.people,m.tools].map((v,i)=><div key={i} className={'it-bar it-bar-'+i} style={{height:(v/max*100)+'%'}} title={String(v)}><b>{v}</b></div>)}</div><small>{month}</small></div>)}</div>{!metrics.months.length&&<p>Aucune donnée disponible.</p>}</article><ITDistribution title="Statut des outils" values={metrics.tools} donut/><ITDistribution title="Avancement des dossiers collaborateurs" values={metrics.people}/><ITDistribution title="Respect des délais des dossiers IT" values={metrics.compliance} donut customLabels={["Dossiers respectés","Dossiers non respectés","Dossiers en cours"]} colors={["#0B7A5E","#C44B55","#D4A72C"]} centerLabel="Dossiers suivis"/></div>
}
export default OutilsIT

function Pagination({total,page,onChange}) {
 const pages=Math.max(1,Math.ceil(total/10)); const current=Math.min(page,pages);
 return <nav className="welcome-pagination" aria-label="Pagination des collaborateurs"><span>{total?((current-1)*10+1)+'–'+Math.min(current*10,total):'0'} sur {total} collaborateurs</span><button type="button" disabled={current<=1} onClick={()=>onChange(current-1)}>‹ Précédent</button><span>Page {current} / {pages}</span><button type="button" disabled={current>=pages} onClick={()=>onChange(current+1)}>Suivant ›</button></nav>
}
