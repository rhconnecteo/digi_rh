import {useEffect,useState} from 'react'
import './SuiviPeriodes.css'
import './SuiviFormation.css'
const api='/api/rh-mouvements/formations'
async function request(url,options){const r=await fetch(url,options);const d=await r.json();if(!r.ok)throw new Error(typeof d.detail==='string'?d.detail:'Opération impossible');return d}
const outcomes=['Fin de formation','Formation terminée','Validée','Non validée','Abandon de formation','Abandon de poste']
export default function SuiviFormation({user}){
 const trainer=user.role==='formateur'
 const [rows,setRows]=useState([]),[options,setOptions]=useState({formateurs:[],collaborateurs:[]}),[error,setError]=useState(''),[busy,setBusy]=useState(false),[selected,setSelected]=useState(null),[person,setPerson]=useState([]),[mode,setMode]=useState('person'),[fpr,setFpr]=useState(''),[pickQuery,setPickQuery]=useState(''),[teacher,setTeacher]=useState(''),[start,setStart]=useState(''),[end,setEnd]=useState(''),[result,setResult]=useState('Validée'),[comment,setComment]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0),[total,setTotal]=useState(0),[kpis,setKpis]=useState({}),[loading,setLoading]=useState(true),[refresh,setRefresh]=useState(0),[optionsLoading,setOptionsLoading]=useState(false),[assignmentCandidate,setAssignmentCandidate]=useState(null)
 const load=()=>setRefresh(n=>n+1)
 useEffect(()=>{
  const controller=new AbortController()
  setLoading(true);setError('')
  const timer=setTimeout(async()=>{
   try{
    const params=new URLSearchParams({page_size:'10',offset:String(page*10),q:query})
    const data=await request(api+'/dashboard?'+params,{signal:controller.signal})
    if(controller.signal.aborted)return
    setRows(data.items);setTotal(data.total);setKpis(data.kpis)
    if(page>0&&page*10>=data.total)setPage(Math.max(0,Math.ceil(data.total/10)-1))
   }catch(e){if(!controller.signal.aborted){setRows([]);setTotal(0);setKpis({});setError(e.message)}}
   finally{if(!controller.signal.aborted)setLoading(false)}
  },query?250:0)
  return()=>{clearTimeout(timer);controller.abort()}
 },[user.id,page,query,refresh])
 function open(row,candidate=null){
  setSelected(row);setAssignmentCandidate(candidate);setMode('person')
  setStart(row?.date_debut||'');setEnd(row?.date_fin||'');setResult(row?.resultat_formateur||(trainer?'En cours':'Validée'))
  setComment(trainer?row?.commentaire_formateur||'':'');setPerson([]);setFpr('');setPickQuery('');setTeacher('')
  if(!row?.id){setOptions({formateurs:[],collaborateurs:[]});setOptionsLoading(true);setError('')}
 }
 useEffect(()=>{
  if(trainer||!selected||selected.id)return
  const controller=new AbortController()
  request(api+'/options',{signal:controller.signal}).then(data=>{
   if(controller.signal.aborted)return
   setOptions(data)
   if(assignmentCandidate){
    const index=data.collaborateurs.findIndex(c=>c.matricule===assignmentCandidate.matricule&&c.fpr===assignmentCandidate.fpr)
    setPerson(index<0?[]:[index])
    if(index<0)setError('Ce collaborateur n’est plus disponible pour une affectation.')
   }
  }).catch(e=>{if(!controller.signal.aborted)setError(e.message)})
   .finally(()=>{if(!controller.signal.aborted)setOptionsLoading(false)})
  return()=>controller.abort()
 },[selected,assignmentCandidate,trainer])
 const chosen=options.collaborateurs.filter((p,i)=>person.includes(i))
 const visible=options.collaborateurs.map((p,i)=>({...p,i})).filter(p=>(mode!=='fpr'||p.fpr===fpr)&&[p.matricule,p.nom_prenoms,p.fpr].join(' ').toLowerCase().includes(pickQuery.toLowerCase()))
 function choose(ids){setPerson(ids);setTeacher('')}
 async function save(e){e.preventDefault();setBusy(true);setError('');try{
 if(selected.id){await request(api+'/'+selected.id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({decision:result,commentaire:comment.trim()||(result==='Formation non nécessaire'?'Formation non nécessaire':''),date_debut:start||null,date_fin:end||null})})}
 else {if(!chosen.length||!teacher)throw new Error('Sélectionnez les collaborateurs et le formateur.');await request(api+'/batch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({formateur_id:Number(teacher),collaborateurs:chosen.map(p=>({matricule:p.matricule,fpr:p.fpr}))})})}
 setSelected(null);load()}catch(e){setError(e.message)}finally{setBusy(false)}}
 return <main className="period-workspace"><header><h1>{trainer?'Mes':'Suivi des'} <em>formations</em></h1><div><button onClick={load}>Actualiser</button> {!trainer&&<button onClick={()=>open({})}>Affecter une formation</button>}</div></header><div className="period-kpis">{[...(!trainer?[['À affecter',kpis.pending??0]]:[]),['Affectées',kpis.assigned??0],['À planifier',kpis.unplanned??0],['En cours',kpis.ongoing??0],['Clôturées',kpis.closed??0]].map(([k,v])=><article key={k}>{k}<strong>{v}</strong></article>)}</div>{error&&<p role="alert">{error}</p>}<section><input aria-label="Rechercher" placeholder="Matricule, nom, FPR…" maxLength={200} value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/><div className="period-table"><table><thead><tr>{['Matricule','Collaborateur','FPR','Formateur','Début','Fin','Résultat formateur','Commentaire formateur','Action'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{loading?<tr><td colSpan="9">Chargement…</td></tr>:rows.map(r=><tr key={r.id}>{[r.matricule,r.nom_prenoms,r.fpr,r.formateur,r.date_debut,r.date_fin,r.resultat_formateur,r.commentaire_formateur].map((v,i)=><td key={i}>{v||'—'}</td>)}<td>{r.pending&&!trainer&&<button onClick={()=>open({},r)}>Affecter</button>}{trainer&&r.decision==='En cours'&&<button onClick={()=>open(r)}>Renseigner</button>}</td></tr>)}</tbody></table>{!loading&&!rows.length&&<p>Aucune formation.</p>}</div><footer><button disabled={!page||loading} onClick={()=>setPage(p=>p-1)}>Précédent</button><span>{total} résultat(s) · {page+1} / {Math.max(1,Math.ceil(total/10))}</span><button disabled={loading||(page+1)*10>=total} onClick={()=>setPage(p=>p+1)}>Suivant</button></footer></section>{selected&&<section className={selected.id?'':'formation-assignment'}><form onSubmit={save}><h2>{selected.id?selected.nom_prenoms:'Nouvelle affectation'}</h2>{!selected.id&&(optionsLoading?<p role="status">Chargement des collaborateurs et formateurs…</p>:<><div className="fa-modes">{[['person','Par collaborateur'],['fpr','Par FPR']].map(([key,label])=><button key={key} type="button" aria-pressed={mode===key} onClick={()=>{setMode(key);setFpr('');setPickQuery('');choose([])}}>{label}</button>)}</div><div className="fa-layout"><div className="fa-panel"><h3>1. Sélection des collaborateurs</h3>{mode==='fpr'&&<label>Référence FPR<select value={fpr} onChange={e=>{setFpr(e.target.value);choose(options.collaborateurs.map((p,i)=>p.fpr===e.target.value?i:-1).filter(i=>i>=0))}}><option value="">Choisir une FPR</option>{[...new Set(options.collaborateurs.map(p=>p.fpr))].map(v=><option key={v}>{v}</option>)}</select></label>}<input className="fa-search" aria-label="Rechercher un collaborateur" placeholder="Rechercher par nom, matricule ou FPR…" value={pickQuery} onChange={e=>setPickQuery(e.target.value)}/><div className="fa-toolbar"><button type="button" aria-pressed={visible.length>0&&visible.every(p=>person.includes(p.i))} onClick={()=>choose([...new Set([...person,...visible.map(p=>p.i)])])}>Tout sélectionner</button><button type="button" onClick={()=>choose([])}>Tout désélectionner</button><strong>{chosen.length} sélectionné(s)</strong></div><div className="fa-list">{visible.map(p=><label key={p.i} className={'fa-person'+(person.includes(p.i)?' is-selected':'')}><input type="checkbox" checked={person.includes(p.i)} onChange={e=>choose(e.target.checked?[...person,p.i]:person.filter(i=>i!==p.i))}/><span><strong>{p.nom_prenoms}</strong><small>{p.matricule} · {p.fpr}</small></span>{p.formation_necessaire&&<small className="fa-need">Formation requise</small>}</label>)}{!visible.length&&<p>Aucun collaborateur à afficher.</p>}</div></div><div className="fa-panel fa-summary"><h3>2. Choix du formateur</h3><label>Formateur<select required value={teacher} disabled={!chosen.length} onChange={e=>setTeacher(e.target.value)}><option value="">Choisir un formateur</option>{options.formateurs.filter(t=>chosen.length&&chosen.every(c=>(t.poles||[]).some(p=>p.trim().toUpperCase()===String(c.pole||'').trim().toUpperCase()))).map(t=><option key={t.id} value={t.id}>{t.nom_prenom}</option>)}</select></label><div className="fa-count"><strong>{chosen.length}</strong><span>Collaborateur(s) à affecter</span></div><small>{chosen.length? [...new Set(chosen.map(c=>c.pole))].join(' · '):'Sélectionnez les collaborateurs.'}</small></div></div></>)}{(selected.id&&trainer&&result!=='Formation non nécessaire')&&<><label>Date de début<input required type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>Date de fin<input required type="date" min={start} value={end} onChange={e=>setEnd(e.target.value)}/></label></>}{selected.id&&<>{trainer&&<label style={{display:'flex',alignItems:'center'}}><input type="checkbox" checked={result==='Formation non nécessaire'} onChange={e=>setResult(e.target.checked?'Formation non nécessaire':'En cours')}/> Formation non nécessaire</label>}<label>Résultat<select value={result} onChange={e=>setResult(e.target.value)}>{(trainer?['En cours','Formation non nécessaire',...outcomes]:outcomes).map(v=><option key={v}>{v}</option>)}</select></label><label>Commentaire<textarea required={result!=='Formation non nécessaire'} value={comment} onChange={e=>setComment(e.target.value)}/></label></>}<button type="submit" disabled={busy||(!selected.id&&(optionsLoading||!chosen.length||!teacher))}>{busy?"Enregistrement…":selected.id?"Enregistrer":"Confirmer l’affectation"}</button> <button type="button" onClick={()=>setSelected(null)}>Annuler</button></form></section>}</main>
}
