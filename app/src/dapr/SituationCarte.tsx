import {useEffect,useMemo,useRef,useState} from 'react';
import {addProtocol,Map as LibreMap,Marker,NavigationControl,ScaleControl,setWorkerUrl,type GeoJSONSource,type LngLatBoundsLike} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import {PMTiles,Protocol} from 'pmtiles';
import type {Feature,FeatureCollection,LineString,Point} from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';
import {buildStyle,type Basemap} from '../map/style';
import {DEFAULT_FILTERS,FILTERS,kindVisible,type Filters} from '../lib/layers';
import {ChunkedSource,DATA_URL,PMTILES_URL,RailTilesSource,loadLine,type LineDoc} from '../lib/data';
import {decodeGeom,positionsAtPk} from '../lib/pk';
import {versAppli} from '../lib/recalage';
import {pkM,fmtM,type Situation,type VoieDapr} from './situation-modele';

setWorkerUrl(workerUrl);
const protocol=new Protocol();
protocol.add(new PMTiles(import.meta.env.VITE_DAPR_PREVIEW==='1'?new ChunkedSource(DATA_URL+'rail/'):new RailTilesSource(PMTILES_URL)));
addProtocol('daprtiles',(request,controller)=>protocol.tile({...request,url:request.url.replace('daprtiles://','pmtiles://')},controller));
type Coord=[number,number];
const safePoint=(doc:LineDoc,pk:string):Coord|null=>{const m=pkM(pk);if(m===null)return null;const p=positionsAtPk(doc,m/1000);return p.length===1?p[0].lonlat:null};
const interp=(a:number[],b:number[],p:number):Coord=>{const t=(p-a[2])/(b[2]-a[2]);return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]};
/** Draw only existing geometry inside the prescribed limits; never bridge gaps or infer a physical track. */
function zones(doc:LineDoc,v:VoieDapr):Feature<LineString>[] {
 const a=pkM(v.debut),b=pkM(v.fin);
 if(a===null||b===null||a===b||!safePoint(doc,v.debut)||!safePoint(doc,v.fin))return [];
 const p1=versAppli(doc.code,a/1000),p2=versAppli(doc.code,b/1000),lo=Math.min(p1,p2),hi=Math.max(p1,p2);
 const features:Feature<LineString>[]=[];
 for(const t of doc.troncons){if(!t.g)continue;const vertices=decodeGeom(t.g);let part:Coord[]=[];
  const flush=()=>{if(part.length>1)features.push({type:'Feature',geometry:{type:'LineString',coordinates:part},properties:{voie:v.nom,role:v.role}});part=[]};
  for(let i=0;i<vertices.length-1;i++){const x=vertices[i],y=vertices[i+1];const l=Math.max(lo,Math.min(x[2],y[2])),h=Math.min(hi,Math.max(x[2],y[2]));if(l>=h||x[2]===y[2]){flush();continue}const from=interp(x,y,x[2]<y[2]?l:h),to=interp(x,y,x[2]<y[2]?h:l);if(part.length&&Math.abs(part[part.length-1][0]-from[0])+Math.abs(part[part.length-1][1]-from[1])>1e-8)flush();if(!part.length)part.push(from);part.push(to)}
  flush();
 }
 return features;
}
export function SituationCarte({s,selected,toggle}:{s:Situation;selected:Set<string>;toggle:(id:string)=>void}){
 const host=useRef<HTMLDivElement>(null),map=useRef<LibreMap|null>(null),markers=useRef<Marker[]>([]),sig=useRef(0),lastFit=useRef(''),toggleRef=useRef(toggle);
 toggleRef.current=toggle;
 const [fallbackZoom,setFallbackZoom]=useState(1);
 const [docs,setDocs]=useState<Record<string,LineDoc>>({}),[filters,setFilters]=useState<Filters>(DEFAULT_FILTERS),[base,setBase]=useState<Basemap>('plan'),[expanded,setExpanded]=useState(false),[error,setError]=useState(''),[ready,setReady]=useState(0),[showZones,setZones]=useState(true),[showBoxes,setBoxes]=useState(true);
 const codes=[...new Set(s.voies.map(v=>v.ligne).filter(x=>/^\d{6}$/.test(x)))].sort().join(',');
 useEffect(()=>{let mounted=true;Promise.all(codes.split(',').filter(Boolean).map(async c=>{try{return [c,await loadLine(c)] as const}catch{return null}})).then(entries=>{if(mounted)setDocs(Object.fromEntries(entries.filter(x=>x!==null)))});return()=>{mounted=false}},[codes]);
 const geo=useMemo(()=>{
  const features:Feature<LineString|Point>[]=[];const points:{id:string;pk:string;label:string;xy:Coord;voie:string;kind:string}[]=[];
  let missing=0;
  for(const v of s.voies){const d=docs[v.ligne];if(!d)continue;features.push(...zones(d,v));
   for(const [type,pk] of [['POA',v.poa],['Réarmement',v.rearmement]])if(pk){const xy=safePoint(d,pk);if(xy)points.push({id:v.id+type,pk,label:type,xy,voie:v.nom,kind:'point'});else missing++}
  }
  for(const p of s.placements){const v=s.voies.find(v=>v.id===p.voie_id),d=v&&docs[v.ligne],xy=d?safePoint(d,p.pk):null;if(xy&&v)points.push({id:p.id,pk:p.pk,label:p.numero||p.type,xy,voie:v.nom,kind:'boitier'});else missing++}
  const fc:FeatureCollection<LineString|Point>={type:'FeatureCollection',features};return {fc,points,missing};
 },[s,docs]);
 const fcRef=useRef(geo.fc);fcRef.current=geo.fc;
 const filterRef=useRef(filters);filterRef.current=filters;
 useEffect(()=>{let active=true;const el=host.current;if(!el)return;
  setError('');buildStyle(base,filterRef.current,{me:null,target:null,acces:null,signal:null,asp:null}).then(style=>{
   if(!active)return;const rail=style.sources.rail;if(rail?.type==='vector')rail.url='daprtiles://'+PMTILES_URL;
   style.sources['dapr-situation']={type:'geojson',data:fcRef.current};
   style.layers.push({id:'dapr-zones',type:'line',source:'dapr-situation',paint:{'line-color':['match',['get','role'],'travail','#2370d4','annoncee','#e39a23','#65748c'],'line-width':7,'line-opacity':0.66,'line-dasharray':[2,1],'line-offset':['match',['get','role'],'travail',-3,'annoncee',3,0]}});
   try{
    const m=new LibreMap({container:el,style,center:[2.5,46.6],zoom:5,maxZoom:19,attributionControl:{compact:true}});map.current=m;
    m.addControl(new NavigationControl({showCompass:true}),'top-right');m.addControl(new ScaleControl({unit:'metric'}),'bottom-left');
    m.on('load',()=>{lastFit.current='';setReady(++sig.current)});m.on('error',e=>{if(e.error?.message?.includes('WebGL'))setError('Carte graphique non disponible ; utilise le schéma linéaire.')});
   }catch(e){console.warn('DAPR MapLibre :',e instanceof Error?e.message:'initialisation impossible');setError('MapLibre ne peut pas démarrer sur cet appareil ; affichage géographique de secours.')}
  }).catch(()=>{if(active)setError('Fond de carte indisponible. Le schéma reste utilisable.')});
  return()=>{active=false;markers.current.forEach(m=>m.remove());markers.current=[];map.current?.remove();map.current=null};
 },[base]);
 useEffect(()=>{const m=map.current;if(!m?.isStyleLoaded())return;
  for(const f of FILTERS)for(const l of f.layers)if(m.getLayer(l))m.setLayoutProperty(l,'visibility',filters[f.key]?'visible':'none');
  if(m.getLayer('dapr-zones'))m.setLayoutProperty('dapr-zones','visibility',showZones?'visible':'none');
 },[filters,ready,showZones]);
 const focus=()=>{setFallbackZoom(1);const m=map.current;if(!m)return;
  const xy:Coord[]=[...geo.points.map(p=>p.xy),...geo.fc.features.flatMap(f=>f.geometry.type==='LineString'?f.geometry.coordinates as Coord[]:[])];
  if(!xy.length){for(const v of s.voies){const doc=docs[v.ligne];const first=doc?.troncons.find(t=>t.g);if(first?.g){const a=decodeGeom(first.g)[0];if(a)xy.push([a[0],a[1]])}}}
  if(!xy.length)return;
  const xs=xy.map(x=>x[0]),ys=xy.map(x=>x[1]);const bounds:LngLatBoundsLike=[[Math.min(...xs),Math.min(...ys)],[Math.max(...xs),Math.max(...ys)]];
  m.fitBounds(bounds,{padding:50,maxZoom:16,duration:0});
 };
 useEffect(()=>{const m=map.current;if(!m?.isStyleLoaded())return;
  (m.getSource('dapr-situation') as GeoJSONSource|undefined)?.setData(geo.fc);
  markers.current.forEach(x=>x.remove());markers.current=[];
  for(const p of geo.points){if(p.kind==='boitier'&&!showBoxes||p.kind==='point'&&!showZones)continue;
   const el=document.createElement(p.kind==='boitier'?'button':'div');el.className='dapr-map-marker '+(p.kind==='point'?'poa':selected.has(p.id)?'picked':'');el.textContent=p.kind==='point'?'P':p.label;el.title=p.label+' · '+p.voie+' · PK '+p.pk+' (repère indicatif de ligne)';
   if(p.kind==='boitier'){el.setAttribute('type','button');el.setAttribute('aria-label',el.title);el.setAttribute('aria-pressed',String(selected.has(p.id)));el.addEventListener('click',ev=>{ev.stopPropagation();toggleRef.current(p.id)})}
   markers.current.push(new Marker({element:el,anchor:'center'}).setLngLat(p.xy).addTo(m));
  }
  const key=s.id+codes+Object.keys(docs).join(',');if(lastFit.current!==key&&Object.keys(docs).length){lastFit.current=key;focus()}
 },[geo,selected,ready,showBoxes,showZones,codes,docs,s.id]);
 return <section className="sit-map-panel"><div className="sit-view-head"><div><h3>Carte PK Rail · MapLibre</h3><p>Positions indicatives sur la ligne, pas sur une voie physique certifiée.</p></div><div className="org-actions"><button className="btn" type="button" onClick={()=>setExpanded(x=>!x)} aria-expanded={expanded}>Couches PK Rail</button><button type="button" className="btn" onClick={focus}>Recentrer</button></div></div>
 {expanded&&<div className="sit-layer-panel"><label>Fond<select value={base} onChange={e=>setBase(e.target.value as Basemap)}><option value="plan">Plan</option><option value="photo">Photo aérienne</option><option value="aucun">Réseau seul</option></select></label><div className="sit-layers"><label className="org-check"><input type="checkbox" checked={showZones} onChange={e=>setZones(e.target.checked)}/>Zones et POA saisis</label><label className="org-check"><input type="checkbox" checked={showBoxes} onChange={e=>setBoxes(e.target.checked)}/>Matériel DAPR</label>{FILTERS.filter(f=>f.group!=='Mes données').map(f=><label key={f.key} className="org-check"><input type="checkbox" checked={filters[f.key]} onChange={e=>setFilters(v=>({...v,[f.key]:e.target.checked}))}/>{f.label}</label>)}</div><p>Données ferroviaires PK Rail. Les données privées locales des autres modules ne sont pas importées.</p></div>}
 <div className={'sit-map '+(error?'sit-map-hidden':'')} ref={host} aria-label="Carte géographique des positions prescrites"/>{error&&<><p role="status">{error}</p><GeoSecours docs={docs} s={s} geo={geo} filters={filters} selected={selected} toggle={toggle} showZones={showZones} showBoxes={showBoxes} zoom={fallbackZoom} onZoom={setFallbackZoom}/></>}
 <div className="sit-legend"><span><i className="work"/>Travaux saisis</span><span><i className="announce"/>Annonce saisie</span><span><i className="device"/>Matériel</span><span><i className="poa"/>POA / réarmement</span></div>
 {geo.missing>0&&<p className="sit-warning">{geo.missing} repère(s) sans position unique dans le référentiel : non affiché(s) sur la carte.</p>}
 <p className="muted small">Les bandes reproduisent les PK saisis, sans signifier une couverture d’annonce ni une position de sécurité. Voies bis : nom conservé sur le schéma, repère de ligne indicatif sur la carte.</p></section>
}

type OverlayGeo={fc:FeatureCollection<LineString|Point>;points:{id:string;pk:string;label:string;xy:Coord;voie:string;kind:string}[];missing:number};
/** Geographic line-coordinate fallback for environments without a WebGL context. It does not imitate a basemap. */
function GeoSecours({docs,s,geo,filters,selected,toggle,showZones,showBoxes,zoom,onZoom}:{docs:Record<string,LineDoc>;s:Situation;geo:OverlayGeo;filters:Filters;selected:Set<string>;toggle:(id:string)=>void;showZones:boolean;showBoxes:boolean;zoom:number;onZoom:(v:number)=>void}){
 const all=Object.values(docs);
 const parts=all.flatMap(d=>d.troncons.flatMap(t=>t.g?[decodeGeom(t.g)]:[]));
 const anchors:Coord[]=[...geo.points.map(x=>x.xy),...geo.fc.features.flatMap(f=>f.geometry.type==='LineString'?f.geometry.coordinates as Coord[]:[])];
 const raw=anchors.length?anchors:parts.flat().map(p=>[p[0],p[1]] as Coord);
 if(!raw.length)return <div className="dapr-empty"><strong>Aucune géométrie disponible</strong><p>Choisis une ligne PK Rail connue.</p></div>;
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const p of raw){minX=Math.min(minX,p[0]);minY=Math.min(minY,p[1]);maxX=Math.max(maxX,p[0]);maxY=Math.max(maxY,p[1])}
 const cx=(minX+maxX)/2,cy=(minY+maxY)/2,cos=Math.max(.1,Math.cos(cy*Math.PI/180));
 const scale=Math.min(700/Math.max(.0008,(maxX-minX)*cos),340/Math.max(.0008,maxY-minY))*zoom;
 const xy=(p:number[])=>[400+(p[0]-cx)*cos*scale,220-(p[1]-cy)*scale];
 const path=(p:number[][])=>p.map((x,i)=>(i?'L':'M')+xy(x).map(n=>n.toFixed(2)).join(' ')).join(' ');
 const visible=(p:number[])=>{const [x,y]=xy(p);return x>20&&x<780&&y>20&&y<420};
 const info=all.flatMap(d=>d.points.filter(p=>kindVisible(filters,p[1])&&visible([p[4],p[5]])).map(p=>({p,xy:[p[4],p[5]]}))).slice(0,100);
 const ticks=filters.pk?s.voies.filter((v,i,a)=>a.findIndex(x=>x.ligne===v.ligne)===i).flatMap(v=>{
  const d=docs[v.ligne];const pts=s.voies.filter(w=>w.ligne===v.ligne).flatMap(w=>[w.debut,w.fin,w.poa,...s.placements.filter(x=>x.voie_id===w.id).map(x=>x.pk)]).map(pkM).filter((n):n is number=>n!==null);
  if(!d||!pts.length)return [];
  const lo=Math.ceil(Math.min(...pts)/100)*100,hi=Math.max(...pts);const result:{pk:number;xy:Coord}[]=[];
  for(let m=lo;m<=hi&&result.length<60;m+=100){const p=safePoint(d,(m/1000).toString());if(p&&visible(p))result.push({pk:m,xy:p})}return result;
 }):[];
 return <div className="sit-fallback"><div className="sit-view-head"><strong>Carte 2D de secours · géométrie PK Rail</strong><div className="org-actions"><button type="button" className="btn" aria-label="Zoom arrière" onClick={()=>onZoom(Math.max(.5,zoom/1.5))}>−</button><button type="button" className="btn" aria-label="Zoom avant" onClick={()=>onZoom(Math.min(8,zoom*1.5))}>+</button></div></div><svg viewBox="0 0 800 440" role="img" aria-label="Carte géographique 2D de secours">
 <defs><clipPath id="dapr-fallback-clip"><rect x="0" y="0" width="800" height="440"/></clipPath><pattern id="dapr-fallback-grid" width="60" height="60" patternUnits="userSpaceOnUse"><path d="M60 0H0V60" fill="none" stroke="#dbe4eb" strokeWidth="1"/></pattern></defs>
 <rect width="800" height="440" fill="#eff3f5"/><rect width="800" height="440" fill="url(#dapr-fallback-grid)"/>
 <g clipPath="url(#dapr-fallback-clip)">{parts.map((p,i)=><path key={i} d={path(p)} fill="none" stroke="#8395a5" strokeWidth="2"/>)}
 {showZones&&geo.fc.features.map((f,i)=>f.geometry.type==='LineString'&&<path key={i} d={path(f.geometry.coordinates)} transform={f.properties?.role==='travail'?'translate(-2 -2)':'translate(2 2)'} fill="none" stroke={f.properties?.role==='travail'?'#2370d4':f.properties?.role==='annoncee'?'#d48818':'#687991'} strokeWidth="5" strokeDasharray="8 3" opacity=".8"/>)}
 {ticks.map((t,i)=>{const [x,y]=xy(t.xy);return <g key={i}><circle cx={x} cy={y} r="3" fill="#314c66"/><text x={x+8} y={y+13} fill="#314c66" fontSize="11">{fmtM(t.pk)}</text></g>})}
 {info.map(({p,xy:at},i)=>{const [x,y]=xy(at);return <g key={i}><rect x={x-5} y={y-5} width="10" height="10" fill={p[1]==='sig_carre'?'#bb2323':'#62778d'} stroke="white"/><text x={x+8} y={y+4} fill="#253b52" fontSize="10">{p[2]?.slice(0,24)||p[1]}</text><title>{p[2]} · {p[3]}</title></g>})}
 {geo.points.filter(p=>p.kind==='boitier'?showBoxes:showZones).map((p,i)=>{const [x,y]=xy(p.xy),lx=x+10,ly=y-9-(i%3)*12;return <g key={p.id} role={p.kind==='boitier'?'button':undefined} tabIndex={p.kind==='boitier'?0:undefined} aria-label={p.label+' · PK '+p.pk} aria-pressed={p.kind==='boitier'?selected.has(p.id):undefined} onClick={()=>{if(p.kind==='boitier')toggle(p.id)}} onKeyDown={e=>{if(p.kind==='boitier'&&(e.key==='Enter'||e.key===' '))toggle(p.id)}} style={{cursor:p.kind==='boitier'?'pointer':'default'}}><rect x={x-8} y={y-8} width="16" height="16" rx="3" fill={p.kind==='point'?'#8135a0':'#183d67'} stroke={selected.has(p.id)?'#f2a900':'white'} strokeWidth={selected.has(p.id)?3:1.5}/><path d={'M '+x+' '+y+' L '+lx+' '+ly} stroke="#64748b" strokeWidth="1"/><text x={lx} y={ly} fontSize="12" fontWeight="bold" fill="#16314e" paintOrder="stroke" stroke="#fff" strokeWidth="3">{p.label} · {p.pk}</text><title>{p.voie} · {p.pk} (repère de ligne)</title></g>})}
 </g><text x="15" y="20" fontSize="12" fill="#64748b">Nord ↑ · sans fond cartographique</text></svg><p className="muted small">Mode sans WebGL : seuls les tracés, PK et repères présents dans les fiches de ligne sont affichés. Les couches vectorielles complètes restent disponibles dans MapLibre sur un appareil compatible.</p></div>
}
