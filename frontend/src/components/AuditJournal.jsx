import {useEffect,useState} from 'react'
const verbs={GET:'Consultation',POST:'Création / action',PUT:'Enregistrement',PATCH:'Modification',DELETE:'Suppression'}
function describe(r){
 const p=r.route||'',m=r.methode
 if(p.includes('/auth/login'))return ['Connexion','Tentative de connexion au compte']
 if(p.includes('/auth/logout'))return ['Connexion','Déconnexion du compte']
 const rules=[
 ['/sante/affiliations','Santé','une affiliation sociale'],
 ['/sante/visites','Santé','une visite médicale d’embauche'],
 ['/formations','Formation','le suivi ou l’affectation de formation'],
 ['/periodes','PE / PP / CDD','le suivi des périodes contractuelles'],
 ['/internes','Mobilité','un mouvement interne'],
 ['/vision360','Vision 360°','le parcours des collaborateurs'],
 ['/auth/users','Administration','les comptes utilisateurs'],
 ['/auth/profile','Mon compte','le profil utilisateur'],
 ['/signatures/','FPR','une validation ou signature FPR'],
 ['/creation-fpr','FPR','les demandes de recrutement'],
 ['/recrutement','Recrutement','le suivi des recrutements'],
 ['/identification-collaborateur','Collaborateurs','les dossiers collaborateurs'],
 ['/test-outils','Test des outils','les retours sur les outils informatiques'],
 ['/outils-it','IT','les dossiers ou le catalogue des outils informatiques'],
 ['/notifications','Notifications','les notifications']
 ]
 const rule=rules.find(x=>p.includes(x[0]))
 return rule?[rule[1],(verbs[m]||'Action')+' : '+rule[2]]:['Autre activité','Opération non catégorisée']
}
function EventDetail({r}){return <details><summary>Voir le détail</summary><p>Référence : {r.cible||'Non enregistrée'}</p><p>Résultat : {r.statut_http<400?'Opération réussie':r.statut_http===409?'Conflit ou règle métier bloquante':r.statut_http===403?'Accès refusé':r.statut_http===422?'Données invalides':'Opération en échec'}</p><p>Code HTTP : {r.statut_http} · {r.duree_ms} ms</p><p>Route technique : {r.route}</p></details>}
const PAGE_SIZES = [10, 25, 50, 100]
const formatNumber = value => value.toLocaleString('fr-FR')

export default function AuditJournal(){
 const [rows,setRows] = useState([])
 const [page,setPage] = useState(0)
 const [pageSize,setPageSize] = useState(10)
 const [total,setTotal] = useState(null)
 const [error,setError] = useState('')
 const [loading,setLoading] = useState(true)
 const [refresh,setRefresh] = useState(0)

 useEffect(()=>{
  const c = new AbortController()
  const query = new URLSearchParams({
   limit: String(pageSize + 1),
   offset: String(page * pageSize),
   include_total: 'true'
  })
  fetch('/api/audit/evenements?' + query, {signal:c.signal, cache:'no-store'})
   .then(async r=>{
    if(!r.ok) throw Error('Impossible de charger le journal ('+r.status+').')
    return r.json()
   })
   .then(data=>{
    if(c.signal.aborted) return
    // The array response is supported during a rolling update from an older API.
    setRows(Array.isArray(data) ? data : data.items)
    setTotal(Array.isArray(data) ? null : data.total)
   })
   .catch(e=>{
    if(!c.signal.aborted){
     setRows([])
     setTotal(null)
     setError(e.message)
    }
   })
   .finally(()=>{if(!c.signal.aborted) setLoading(false)})
  return ()=>c.abort()
 },[page,pageSize,refresh])

 const beginLoad = ()=>{
  setLoading(true)
  setError('')
 }
 const goToPage = next=>{
  beginLoad()
  setPage(next)
 }
 const changePageSize = e=>{
  const next = Number(e.target.value)
  if(next === pageSize) return
  beginLoad()
  setPage(0)
  setPageSize(next)
 }
 const refreshJournal = ()=>{
  beginLoad()
  setRefresh(n=>n+1)
 }

 const visibleRows = rows.slice(0,pageSize)
 const first = visibleRows.length ? page * pageSize + 1 : 0
 const last = visibleRows.length ? page * pageSize + visibleRows.length : 0
 const pageCount = total === null ? null : Math.max(1,Math.ceil(total/pageSize))
 const hasNext = total === null ? rows.length > pageSize : (page+1)*pageSize < total
 const range = visibleRows.length
  ? total === null
   ? `Lignes ${formatNumber(first)} à ${formatNumber(last)} · ${formatNumber(visibleRows.length)} affichées`
   : `${formatNumber(first)}–${formatNumber(last)} sur ${formatNumber(total)} événements`
  : total ? `0 ligne affichée sur ${formatNumber(total)} événements` : '0 événement'

 return (
  <section className="audit-journal" aria-busy={loading}>
   <header>
    <h3>Journal <em>d’audit</em></h3>
    <div className="audit-header-actions">
     <label className="audit-page-size" htmlFor="audit-page-size">
      Lignes par page
      <select id="audit-page-size" value={pageSize} onChange={changePageSize}>
       {PAGE_SIZES.map(size=><option key={size} value={size}>{size}</option>)}
      </select>
     </label>
     <button type="button" onClick={refreshJournal}>Actualiser</button>
    </div>
   </header>
   <p>Historique des opérations enregistrées par le serveur.</p>
   {error&&<p role="alert">{error}</p>}
   <div className="audit-table-wrap">
    <table>
     <thead><tr>{['Date et heure','Utilisateur','Rôle','Module','Activité','Résultat','Détails'].map(h=><th key={h}>{h}</th>)}</tr></thead>
     <tbody>
      {loading ? <tr><td colSpan="7">Chargement…</td></tr>
       : visibleRows.length ? visibleRows.map(r=>
        <tr key={r.id}>
         <td>{new Date(r.date_evenement).toLocaleString('fr-FR')}</td>
         <td>{r.utilisateur||r.utilisateur_id||'Non identifié'}</td>
         <td>{r.role||'—'}</td>
         <td>{describe(r)[0]}</td>
         <td>{describe(r)[1]}</td>
         <td><span className={'audit-status '+(r.statut_http<400?'ok':'bad')}>{r.statut_http<400?'Succès':'Échec'}</span></td>
         <td><EventDetail r={r}/></td>
        </tr>)
       : <tr><td colSpan="7">{error ? 'Journal indisponible.' : 'Aucun événement enregistré.'}</td></tr>}
     </tbody>
    </table>
   </div>
   <footer>
    <button type="button" disabled={!page||loading} onClick={()=>goToPage(page-1)}>Précédent</button>
    <span className="audit-page-summary" role="status">
     {loading ? 'Chargement…' : <>
      <span>{range}</span>
      <span className="audit-page-number">Page {formatNumber(page+1)}{pageCount !== null ? ' sur '+formatNumber(pageCount) : ''}</span>
     </>}
    </span>
    <button type="button" disabled={!hasNext||loading||Boolean(error)} onClick={()=>goToPage(page+1)}>Suivant</button>
   </footer>
  </section>
 )
}
