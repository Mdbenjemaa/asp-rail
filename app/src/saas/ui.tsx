import type { ReactNode } from 'react';
import { Icon } from '../components/parts';

export function SaasBrand({sub='Espace entreprise'}:{sub?:string}){
  return <div className="saas-brand"><img src={`${import.meta.env.BASE_URL}icon-192.png`} width={38} height={38} alt=""/><span><b>ASP Rail</b><small>{sub}</small></span></div>;
}
export function SaasMetric({label,value,description,icon,accent=''}:{label:string;value:ReactNode;description?:string;icon:string;accent?:string}){
  return <div className={'saas-metric '+accent}><span className="saas-metric-icon"><Icon name={icon} size={20}/></span><span className="saas-metric-label">{label}</span><strong>{value}</strong>{description&&<small>{description}</small>}</div>;
}
export function SaasStatusBar({label,rows}:{label:string;rows:{label:string;count:number;color:string}[]}){
  const total=rows.reduce((n,r)=>n+r.count,0);
  return <div className="saas-distribution" role="group" aria-label={label}>
    <div className="saas-segment-bar" aria-hidden>{total>0?rows.filter(r=>r.count>0).map(r=><span key={r.label} className={'saas-segment '+r.color} style={{width:`${100*r.count/total}%`}}/>):<span className="saas-segment vide" style={{width:'100%'}}/>}</div>
    <ul className="saas-legend">{rows.map(r=><li key={r.label}><i className={'saas-segment '+r.color} aria-hidden/><span>{r.label}</span><b>{r.count}</b></li>)}</ul>
  </div>;
}

export function SaasLoginHero({mode}:{mode:'terrain'|'admin'}){
  const terrain=mode==='terrain';
  return <aside className="saas-login-hero" aria-label={terrain?'ASP Rail espace terrain':'ASP Rail administration'}>
    <SaasBrand sub={terrain?'Plateforme ferroviaire':'Administration entreprise'}/>
    <div><p className="saas-kicker" style={{color:'#ffc400'}}>{terrain?'TERRAIN & ENTREPRISE':'SUPERVISION OPÉRATIONNELLE'}</p><h2>{terrain?'Tes missions ferroviaires, à portée de main.':'Pilote tes équipes et tes chantiers.'}</h2></div>
    <p>{terrain?'Repérage, missions et documents dans l’espace terrain. Les comptes nominatifs donnent accès à la gestion selon les rôles attribués.':'Un espace d’administration pour les agents, les chantiers, le matériel et les archives de l’entreprise.'}</p>
    <ul className="saas-login-features">
      <li><Icon name="map" size={22}/> {terrain?'Carte et repérage ferroviaire':'Chantiers et présence déclarée'}</li>
      <li><Icon name="people" size={22}/> {terrain?'Outils adaptés aux missions':'Gestion des agents et des équipes'}</li>
      <li><Icon name="file" size={22}/> Documents et historique</li>
    </ul>
  </aside>;
}
