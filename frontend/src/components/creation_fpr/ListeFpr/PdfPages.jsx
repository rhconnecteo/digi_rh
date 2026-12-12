import {useEffect,useRef,useState} from 'react'
import {getDocument,GlobalWorkerOptions} from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
GlobalWorkerOptions.workerSrc=workerUrl
function Page({doc,number,zoom}){
 const ref=useRef(null)
 useEffect(()=>{let active=true,task;doc.getPage(number).then(page=>{if(!active)return;const canvas=ref.current;const viewport=page.getViewport({scale:zoom*96/72});const dpr=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.ceil(viewport.width*dpr);canvas.height=Math.ceil(viewport.height*dpr);canvas.style.width=viewport.width+'px';canvas.style.height='auto';task=page.render({canvasContext:canvas.getContext('2d'),viewport,transform:[dpr,0,0,dpr,0,0]});return task.promise}).catch(e=>{if(active&&e.name!=='RenderingCancelledException')console.error(e)});return()=>{active=false;task?.cancel()}},[doc,number,zoom])
 return <div style={{margin:'0 auto 20px',width:'fit-content',maxWidth:'100%'}}><canvas ref={ref} aria-label={'Page '+number} style={{display:'block',maxWidth:'100%',background:'white',boxShadow:'0 4px 18px #0002'}}/><p style={{textAlign:'center'}}>Page {number} / {doc.numPages}</p></div>
}
export default function PdfPages({src,title}){
 const [doc,setDoc]=useState(null),[error,setError]=useState(''),[zoom,setZoom]=useState(1)
 useEffect(()=>{let active=true;setDoc(null);setError('');const task=getDocument({url:src.split('#')[0],withCredentials:true});task.promise.then(d=>{if(active)setDoc(d)}).catch(()=>{if(active)setError('Impossible de charger le PDF.')});return()=>{active=false;void task.destroy().catch(()=>{})}},[src])
 return <section aria-label={title} style={{height:'auto',maxHeight:'none',overflow:'visible',minWidth:0,background:'#e7ecf4',padding:16,borderRadius:12}}><div style={{display:'flex',gap:12,alignItems:'center',justifyContent:'center',marginBottom:16}}><button type="button" onClick={()=>setZoom(z=>Math.max(.5,z-.1))}>−</button><span>{Math.round(zoom*100)} %</span><button type="button" onClick={()=>setZoom(z=>Math.min(2,z+.1))}>+</button><button type="button" onClick={()=>setZoom(1)}>100 %</button><a href={src.split('#')[0]} target="_blank" rel="noreferrer">Ouvrir le PDF</a></div>{error?<p role="alert">{error}</p>:doc?Array.from({length:doc.numPages},(_,i)=><Page key={i} doc={doc} number={i+1} zoom={zoom}/>):<p role="status">Chargement du PDF…</p>}</section>
}
