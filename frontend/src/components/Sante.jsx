import {useState} from 'react'
const affiliations=[{nom:'OSTIE',statuts:'CDI / CDD'},{nom:'ASCOMA',statuts:'CDI / CDD'},{nom:'FUNHECE',statuts:'Intérimaire'}]
export default function Sante(){
 const [active,setActive]=useState('OSTIE')
 return <main style={{padding:'24px'}}><section style={{borderRadius:24,padding:24,background:'var(--surface,#fff)'}}><h1 style={{fontFamily:'Fraunces,serif',margin:'0 0 8px'}}>Santé</h1><p>Affiliations des collaborateurs</p><nav aria-label="Organismes de santé" style={{display:'flex',flexWrap:'wrap',gap:12,margin:'24px 0'}}>{affiliations.map(a=><button key={a.nom} type="button" aria-pressed={active===a.nom} onClick={()=>setActive(a.nom)} style={{flex:'1 1 180px',padding:16,border:0,borderRadius:18,background:active===a.nom?'#0B7A5E':'#E7ECF4',color:active===a.nom?'white':'#1f2a44',cursor:'pointer',font:'inherit'}}><strong>{a.nom}</strong><div style={{marginTop:6}}>{a.statuts}</div></button>)}</nav><h2>{active}</h2><p>Statuts concernés : {affiliations.find(a=>a.nom===active).statuts}</p></section></main>
}
