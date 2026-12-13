import {useEffect,useState} from 'react'
import './Vision360.css'
const name=c=>[c.prenom,c.nom].filter(Boolean).join(' ')
const deadline=v=>{if(!v)return '';const d=new Date(v+'T00:00:00Z');if(!Number.isFinite(d.getTime()))return '';for(let n=0;n<5;){d.setUTCDate(d.getUTCDate()+1);if(d.getUTCDay()%6!==0)n++}return d.toISOString().slice(0,10)}
const suivi=t=>{const limit=deadline(t.date_debut);if(!limit)return 'Non démarré';if(t.date_fin)return t.date_fin<=limit?'Respecté':'Non respecté';return new Date().toISOString().slice(0,10)>limit?'Non respecté':'En cours'}
const date=v=>v?new Date(v.length===10?v+'T00:00:00':v).toLocaleDateString('fr-FR'):'Non renseigné'
const statusTone=value=>{
 const s=String(value??'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 if(!s||['—','non renseigne','non demarre','non concerne'].includes(s))return 'neutral'
 if(/^(inapte|non valide|non respecte|ne fonctionne pas|non fonctionnel|abandon|bloque|refus)/.test(s))return 'danger'
 if(/^(apte|valide|termine|finalise|respecte|fonctionne|fonctionnel|affilie|carte deja recue|formation terminee|fin de formation|fin pe|fin pp|fin cdd)/.test(s))return 'success'
 if(/^(en attente|a renseigner|a affecter|a tester|a creer)/.test(s))return 'warning'
 if(/^(a planifier|renouvellement)/.test(s))return 'purple'
 if(/^(en cours|en formation|en periode)/.test(s))return 'info'
 return null
}
function Status({value}){
 const tone=statusTone(value)
 return tone?<span className={'v360-pill v360-pill--'+tone}><span aria-hidden="true" className="v360-pill-dot"/>{value||'Non renseigné'}</span>:<>{value}</>
}
export default function Vision360(){
 const [rows,setRows]=useState([]),[query,setQuery]=useState(''),[id,setId]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(true)
 async function load(){setLoading(true);setError('');try{const r=await fetch('/api/rh-mouvements/vision360',{cache:'no-store'});if(!r.ok)throw new Error('Impossible de charger les dossiers autorisés.');setRows(await r.json())}catch(e){setError(e.message)}finally{setLoading(false)}}
 useEffect(()=>{void load()},[])
 const c=rows.find(r=>r.id===id)
 const tools=c?.outils||[]
 const comments=[...tools.map(t=>({name:t.nom,...t.retour})),{name:'E-mail Connecteo',...c?.retour_mail_connecteo}].filter(t=>t.updated_at).sort((a,b)=>b.updated_at.localeCompare(a.updated_at))
 const created=tools.filter(t=>t.statut_creation==='Terminé').length
 const working=tools.filter(t=>t.statut_creation==='Terminé'&&t.retour?.statut==='Fonctionne').length
 const issues=comments.filter(t=>t.statut==='Ne fonctionne pas').length
 const show=v=>v===null||v===undefined||v===''?'Non renseigné':String(v)
 const table=(title,headers,records,empty='Aucune donnée enregistrée.')=><section className="v360-report-section"><h3 className="v360-section-title" data-section={title.slice(0,2)}><span className="v360-section-number">{title.slice(0,2)}</span><span className="v360-section-label">{title.replace(/^\d+\s*—\s*/,'')}</span></h3><div className="v360-tool-table-wrap"><table className="v360-tool-table"><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{records.length?records.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{(v==null||v===''||/^(état|résultat|décision|création|suivi|vérification)/i.test(headers[j])||v==='Non renseigné')?<Status value={show(v)}/>:show(v)}</td>)}</tr>):<tr><td colSpan={headers.length}><span className="v360-empty-row"><Status value={empty.startsWith('En attente')?empty:'Non renseigné'}/>{!empty.startsWith('En attente')&&<span>{empty}</span>}</span></td></tr>}</tbody></table></div></section>
 return <main className="v360"><header><h1>Vision <em>360°</em></h1><button onClick={load}>Actualiser</button></header>{error&&<p role="alert">{error}</p>}<div className="v360-layout"><aside><div className="v360-search-head"><span className="v360-eyebrow">Dossiers individuels</span><strong>{rows.length} collaborateurs</strong></div><label>Rechercher un collaborateur<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nom, matricule, fonction…"/></label><div className="v360-person-list">{loading?<p>Chargement…</p>:rows.filter(r=>[name(r),r.matricule,r.fonction,r.rattachement].join(' ').toLowerCase().includes(query.toLowerCase())).map(r=><button key={r.id} className={id===r.id?'selected':''} onClick={()=>setId(r.id)}><strong>{name(r)||r.matricule}</strong><small>{r.matricule} · {r.fonction}</small></button>)}</div></aside><section className="v360-report">{!c?<div className="v360-empty"><svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="10" y="5" width="28" height="38" rx="5" stroke="currentColor" strokeWidth="2"/><circle cx="24" cy="17" r="5" stroke="currentColor" strokeWidth="2"/><path d="M16 29h16M16 35h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg><h2>Dossier individuel</h2><p>Sélectionnez un collaborateur pour consulter son parcours.</p></div>:<><header className="v360-report-heading"><div><small>CONNECTEO · DOSSIER INDIVIDUEL</small><h2>{name(c)}</h2><p>{c.matricule} · {c.fonction}</p></div><button onClick={()=>window.print()}>Imprimer / PDF</button></header>
 {table('01 — Identification du collaborateur',['Information','Valeur','Information','Valeur'],[['Matricule',c.matricule,'Matricule groupe',c.matricule_groupe],['Nom et prénoms',name(c),'Date d’embauche',date(c.date_embauche)],['Statut',c.statut,'Fonction',c.fonction],['Niveau',c.niveau,'Rattachement',c.rattachement],['Pôle',c.pole,'Login',c.login],['Login YAS',c.login_yas,'E-mail Connecteo',c.mail_connecteo]])}
 {c.identification_hse&&<>{table('01 — Informations personnelles',['Information','Valeur','Information','Valeur'],[['Sexe',c.identification_hse.sexe,'Date de naissance',date(c.identification_hse.date_naissance)],['Lieu de naissance',c.identification_hse.lieu_naissance,'CIN',c.identification_hse.cin],['Date CIN',date(c.identification_hse.date_cin),'Lieu de délivrance',c.identification_hse.lieu_delivrance_cin],['Adresse',c.identification_hse.adresse_actuelle,'Téléphone',c.identification_hse.numero_perso],['E-mail personnel',c.identification_hse.mail_perso,'Numéro CNAPS',c.identification_hse.cnaps],['Contact d’urgence',c.identification_hse.personne_urgence,'Téléphone urgence',c.identification_hse.contact_urgence]])}{table('01 — Situation familiale',['Situation matrimoniale','Époux / Épouse','Date de mariage'],[[c.identification_hse.situation_matrimoniale,c.identification_hse.nom_conjoint,date(c.identification_hse.date_mariage)]])}{table('01 — Enfants',['Nom','Date de naissance','Sexe'],Array.from({length:6},(_,i)=>i+1).filter(i=>c.identification_hse['enfant_'+i]).map(i=>[c.identification_hse['enfant_'+i],date(c.identification_hse['date_naissance_enfant_'+i]),c.identification_hse['sexe_enfant_'+i]]),'Aucun enfant renseigné.')}</>}
 {table('02 — Recrutement et intégration',['Référence FPR','Date d’embauche','Fonction','Statut'],[[c.nom_fpr,date(c.date_embauche),c.fonction,c.statut]])}
 {c.aptitude==='Inapte'&&<p className="v360-blocked" role="alert"><Status value="Inapte"/> <strong>Parcours clôturé</strong> — Le dossier d’intégration ne sera plus traité.</p>}
 {table('03 — Visite médicale',['Date','Résultat'],[[date(c.date_visite),c.aptitude||'Non renseigné']])}
 {table('04 — Formation',['FPR','Formateur','Affectation','Début','Fin','Résultat','Date résultat'],(c.formations||[]).map(f=>[f.fpr,f.formateur,date(f.date_affectation),date(f.date_debut),date(f.date_fin),f.resultat_formateur||(!f.date_debut?'À planifier':'En cours'),date(f.date_resultat)]),c.formation_necessaire?'En attente d’affectation':'Aucune formation enregistrée.')}
 {table('05 — PE / PP / CDD',['FPR','Type','Début','Échéance initiale','Échéance actuelle','Décision','Date décision'],(c.periodes||[]).map(p=>[p.fpr,p.type_periode,date(p.date_debut),date(p.echeance_initiale),date(p.date_fin),p.decision==='En cours'&&p.date_fin<new Date().toISOString().slice(0,10)?'En attente de décision':p.decision,date(p.date_validation)]))}
 {table('06 — Affiliations',['Organisme','État','Date'],(c.affiliations||[]).map(a=>[a.organisme,a.etat,date(a.date_affiliation)]))}
 <p>Date limite IT : {date(c.date_deadline)} · <Status value={c.aptitude==='Inapte'?'Inapte':c.aucun_outil_requis?'Aucun outil requis':!tools.length?'En attente d’attribution':created===tools.length?'Finalisée':'En cours'}/></p>
 {table('07 — Outils informatiques',['Outil','Ticket','Début','Échéance','Fin','Création','Suivi','Vérification','Commentaire'],tools.map(t=>[t.nom,t.ticket,date(t.date_debut),date(deadline(t.date_debut)),date(t.date_fin),c.aptitude==='Inapte'&&t.statut_creation!=='Terminé'?'Inapte':t.statut_creation,c.aptitude==='Inapte'?'Inapte':suivi(t),t.retour?.statut,t.retour?.commentaire]))}
 {table('08 — E-mail Connecteo',['Adresse','État','Commentaire','Date du retour'],[[c.mail_connecteo,c.retour_mail_connecteo?.statut,c.retour_mail_connecteo?.commentaire,date(c.retour_mail_connecteo?.updated_at)]])}
 {table('09 — Derniers retours enregistrés',['Outil','État','Commentaire','Date'],comments.map(t=>[t.name,t.statut,t.commentaire,date(t.updated_at)]))}
 </>}</section></div></main>
}
