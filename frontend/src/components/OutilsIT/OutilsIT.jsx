import { useCallback, useEffect, useMemo, useState } from 'react'
import { getApiErrorMessage, readJsonResponse } from '../../api'
import './OutilsIT.css'

const today = () => {
  const date = new Date()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function toolDeadline(value) {
  if (!value) return ''
  const d = new Date(value+'T00:00:00Z')
  if (Number.isNaN(d.getTime())) return ''
  for(let n=0;n<15;) {d.setUTCDate(d.getUTCDate()+1);if(d.getUTCDay()!==0 && d.getUTCDay()!==6)n++}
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
  const [activeTab, setActiveTab] = useState('dossier')
  const [selectedId, setSelectedId] = useState('')
  const [isDossierDialogOpen, setIsDossierDialogOpen] = useState(false)
  const [search, setSearch] = useState('')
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

  const filteredCollaborators = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('fr')
    if (!query) return collaborators
    return collaborators.filter((item) => (
      [item.matricule, item.nom, item.prenom, item.login, item.mail_cnto]
        .some((value) => String(value || '').toLocaleLowerCase('fr').includes(query))
    ))
  }, [collaborators, search])

  const dossiers = useMemo(
    () => collaborators.filter((item) => item.dossier),
    [collaborators],
  )

  const metrics = useMemo(() => ({
    total: dossiers.length,
    ongoing: dossiers.filter((item) => item.dossier.etat === 'En cours').length,
    completed: dossiers.filter((item) => item.dossier.etat === 'Terminé').length,
    overdue: dossiers.filter((item) => item.dossier.statut_suivi === 'Non respecté').length,
  }), [dossiers])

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
    if (!selectedCollaborator) {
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
      if (await loadData()) setNotice('Le dossier IT a été enregistré.')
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
          <p className="outils-it-eyebrow">Espace informatique</p>
          <h1>Création des outils</h1>
          <p className="outils-it-subtitle">
            Gérez les accès, tickets et échéances à partir des informations collaborateur existantes.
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
            <div className="outils-it-list-toolbar">
              <label>
                Rechercher un collaborateur
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Matricule, nom, login ou e-mail"
                />
              </label>
            </div>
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
                    <th>Dossier</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filteredCollaborators.map((item) => (
                    <tr key={item.id}>
                      <td>{item.matricule || '—'}</td>
                      <td>{displayName(item)}</td>
                      <td>{[item.fonction, item.pole].filter(Boolean).join(' · ') || '—'}</td>
                      <td>{formatDate(item.date_embauche)}</td>
                      <td>{item.login || '—'}</td>
                      <td>{item.mail_cnto || '—'}</td>
                      <td>
                        {item.dossier ? (
                          <span className={`outils-it-status ${item.dossier.etat === 'Terminé' ? 'is-done' : ''}`}>
                            {item.dossier.etat}
                          </span>
                        ) : (
                          <span className="outils-it-status is-new">À créer</span>
                        )}
                      </td>
                      <td>
                        <button
                          className="outils-it-open-button"
                          type="button"
                          onClick={() => openDossier(item)}
                        >
                          Gérer les outils
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!filteredCollaborators.length && (
                    <tr>
                      <td className="outils-it-table-empty" colSpan="8">
                        {collaborators.length
                          ? 'Aucun résultat pour cette recherche.'
                          : 'Aucun collaborateur n’est disponible.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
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
                        <button
                          className="outils-it-remove-button"
                          type="button"
                          aria-label={`Supprimer ${row.outil_id ? 'cet outil' : 'cette ligne'}`}
                          disabled={dossierForm.skipTools}
                          onClick={() => setToolPendingRemoval(row)}
                        >
                          Retirer
                        </button>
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
            <MetricCard label="Dossiers suivis" value={metrics.total} />
            <MetricCard label="En cours" value={metrics.ongoing} />
            <MetricCard label="Terminés" value={metrics.completed} />
            <MetricCard label="En retard" value={metrics.overdue} isWarning />
          </div>
          <div className="outils-it-panel">
            <div className="outils-it-panel-heading">
              <div>
                <h2>Suivi des dossiers</h2>
                <p>Ouvrez un dossier pour modifier ses demandes d’outils.</p>
              </div>
            </div>
            <div className="outils-it-table-wrap">
              <table className="outils-it-table">
                <thead>
                  <tr>
                    <th>Matricule</th>
                    <th>Collaborateur</th>
                    <th>Fonction / pôle</th>
                    <th>Login</th>
                    <th>Date d’embauche</th>
                    <th>Échéance</th>
                    <th>Outils terminés</th>
                    <th>État</th>
                    <th>Suivi</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {dossiers.map((item) => (
                    <tr key={item.id}>
                      <td>{item.matricule || '—'}</td>
                      <td>{displayName(item)}</td>
                      <td>{[item.fonction, item.pole].filter(Boolean).join(' · ') || '—'}</td>
                      <td>{item.login || '—'}</td>
                      <td>{formatDate(item.date_embauche)}</td>
                      <td>{formatDate(item.dossier.date_deadline)}</td>
                      <td>{item.dossier.outils.filter(tool=>tool.statut==='Terminé').length}/{item.dossier.outils.length}</td>
                      <td>
                        <span className={`outils-it-status ${item.dossier.etat === 'Terminé' ? 'is-done' : ''}`}>
                          {item.dossier.etat}
                        </span>
                      </td>
                      <td><span className={`outils-it-status ${item.dossier.statut_suivi==='Respecté'?'is-done':item.dossier.statut_suivi==='Non respecté'?'is-late':''}`}>{item.dossier.statut_suivi}</span></td>
                      <td>
                        <button className="outils-it-link-button" type="button" onClick={() => openDossier(item)}>
                          Ouvrir
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!dossiers.length && (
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
                    <span>{formatDate(tool.date_debut)} → {formatDate(tool.date_fin)}</span>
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

export default OutilsIT
