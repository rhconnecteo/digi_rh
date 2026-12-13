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
export default function AuditJournal(){
 const [rows,setRows]=useState([]),[page,setPage]=useState(0),[error,setError]=useState(''),[loading,setLoading]=useState(true),[refresh,setRefresh]=useState(0)
 useEffect(()=>{const c=new AbortController();setLoading(true);setError('');fetch('/api/audit/evenements?limit=11&offset='+page*10,{signal:c.signal,cache:'no-store'}).then(async r=>{if(!r.ok)throw Error('Impossible de charger le journal ('+r.status+').');return r.json()}).then(setRows).catch(e=>{if(e.name!=='AbortError')setError(e.message)}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[page,refresh])
 return <section className="audit-journal"><header><h3>Journal <em>d’audit</em></h3><button type="button" onClick={()=>setRefresh(n=>n+1)}>Actualiser</button></header><p>Historique des opérations enregistrées par le serveur.</p>{error&&<p role="alert">{error}</p>}<div className="audit-table-wrap"><table><thead><tr>{['Date et heure','Utilisateur','Rôle','Module','Activité','Résultat','Détails'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{loading?<tr><td colSpan="7">Chargement…</td></tr>:rows.length?rows.slice(0,10).map(r=><tr key={r.id}><td>{new Date(r.date_evenement).toLocaleString('fr-FR')}</td><td>{r.utilisateur||r.utilisateur_id||'Non identifié'}</td><td>{r.role||'—'}</td><td>{describe(r)[0]}</td><td>{describe(r)[1]}</td><td><span className={'audit-status '+(r.statut_http<400?'ok':'bad')}>{r.statut_http<400?'Succès':'Échec'}</span></td><td><EventDetail r={r}/></td></tr>):<tr><td colSpan="7">Aucun événement enregistré.</td></tr>}</tbody></table></div><footer><button type="button" disabled={!page||loading} onClick={()=>setPage(n=>n-1)}>Précédent</button><span>Page {page+1}</span><button type="button" disabled={rows.length<11||loading} onClick={()=>setPage(n=>n+1)}>Suivant</button></footer></section>
}
