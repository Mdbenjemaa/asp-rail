import { useState,type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Icon } from '../components/parts';
import { SaasMetric } from '../saas/ui';
import { useDesktop } from '../saas/useDesktop';
import { csvCell,type Attribution,type Entreprise } from './modele';
import { MODULES,ETATS,permissions,aRole,minutesTexte,heuresExportables,type Dossier,type MetiersData,type ModuleMetier,type ModuleOption,type ActionMetier } from './metiers-modele';
import './metiers.css';
import {TerrainNominatif} from '../materiel/TerrainNominatif';

type Rpc='asp_org_metier_action'|'asp_org_config_metiers'|'asp_org_piece_action';
export type MutationMetier=(rpc:Rpc,action:string,p:Record<string,unknown>)=>Promise<boolean>;
const TITRES:Record<string,string>={creer:'Créé',modifier:'Corrigé',soumettre:'Confirmé et soumis',rapport_recu:'Rapport de clôture reçu',importer_rapport:'Rapport rattaché après vérification',controler:'Contrôle chef',valider:'Validation',corriger:'Retour à corriger',prendre_qse:'Pris en charge QSE',traiter_qse:'Action corrective clôturée',transmettre:'Transmis à la paie',annuler_planning:'Planning annulé',piece_jointe:'Justificatif joint'};
const ACTIONS:Record<ActionMetier,string>={modifier:'Modifier',soumettre:'Confirmer et envoyer',controler:'Contrôler et transmettre',valider:'Valider',corriger:'Demander une correction',prendre_qse:'Prendre en charge',traiter_qse:'Clôturer le traitement QSE',transmettre:'Marquer transmis',annuler_planning:'Annuler le service'};
const date=(v:string)=>v.slice(0,10).split('-').reverse().join('/');
const jour=()=>new Date().toLocaleDateString('sv',{timeZone:'Europe/Paris'});
const heure=(v:string)=>new Date(v).toLocaleString('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const texte=(e:unknown)=>e&&typeof e==='object'&&'message' in e?String(e.message):'Le serveur ne répond pas.';
function download(blob:Blob,nom:string){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=nom;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function ownAgent(roles:Attribution[]){return roles.filter(r=>r.role==='agent'&&r.actif);}
export function MetiersOverview({data,roles,uid,onOpen}:{data:MetiersData;roles:Attribution[];uid:string;onOpen:(t:ModuleMetier)=>void}){
 const modules=(Object.keys(MODULES) as ModuleMetier[]).filter(t=>MODULES[t].roles.some(r=>roles.some(x=>x.role===r)));
 if(!modules.length)return null;
 return <section className="org-card"><div className="saas-panel-title"><h2>Modules métiers</h2><span className="org-count">{modules.length} espaces selon tes rôles</span></div><div className="metier-overview-grid">
  {modules.map(t=>{const ds=data.dossiers.filter(d=>d.type===t);const n=ds.filter(d=>permissions(d,uid,roles).some(a=>!['modifier','soumettre','annuler_planning'].includes(a))).length;return <button key={t} className="metier-module" onClick={()=>onOpen(t)}><Icon name={MODULES[t].icon} size={24}/><div><strong>{MODULES[t].nom}</strong><small>{ds.length} dossier(s) visible(s) · {n} à traiter{!data.modules[t]?' · créations suspendues':''}</small></div><Icon name="right" size={18}/></button>;})}
 </div></section>;
}

export function ModulesConfig({e,data,busy,mutate}:{e:Entreprise;data:MetiersData;busy:boolean;mutate:MutationMetier}){
 const [code,setCode]=useState(''),[agent,setAgent]=useState('');
 const [archive,setArchive]=useState('');
 const a=data.archives_a_rattacher.find(x=>x.id===archive);
 const choisi=data.codes.find(c=>c.id===code);
 return <div className="org-management">
   <section className="org-card metier-span"><h2>Modules de l’entreprise</h2><p>Le paramétrage local bloque les nouvelles créations ; les dossiers existants restent traitables. Les droits de plateforme restent distincts. Aucune facturation ou souscription automatique.</p>
    <div className="metier-module-settings">{Object.entries({...MODULES,vd:{nom:'Voyages de détente',icon:'map',roles:[]}}).map(([k,m])=>{const t=k as ModuleOption,c=data.module_config[t]??{actif:true,autorise:true};return <article key={t} className="metier-setting"><strong><Icon name={m.icon} size={22}/> {m.nom}</strong><span className="org-statut">{data.modules[t]?'Actif':'Créations suspendues'}</span>
      {data.plateforme&&<label className="org-check"><input type="checkbox" checked={c.autorise} disabled={busy} onChange={ev=>void mutate('asp_org_config_metiers','entitlement',{entreprise_id:e.id,module:t,actif:ev.target.checked})}/> Autorisation plateforme</label>}
      {e.admin&&<label className="org-check"><input type="checkbox" checked={c.actif} disabled={busy||!c.autorise} onChange={ev=>void mutate('asp_org_config_metiers','module',{entreprise_id:e.id,module:t,actif:ev.target.checked})}/> Activé par l’entreprise</label>}
    </article>;})}</div>
   </section>
   {data.plateforme&&<section className="org-card metier-span"><h2>Entreprises clientes</h2><div className="saas-table-wrap"><table className="saas-table"><thead><tr><th>Entreprise</th><th>Modules activés</th></tr></thead><tbody>{data.plateforme_entreprises.map(x=><tr key={x.id}><td>{x.nom}</td><td>{Object.values(x.modules).filter(Boolean).length} / {Object.keys(MODULES).length+1}</td></tr>)}</tbody></table></div><p className="muted small">Sélectionne une entreprise dans la barre du haut pour gérer ses droits de modules.</p></section>}
   {e.admin&&<>
     <section className="org-card"><h2>Rattachement terrain nominatif</h2><p>Associe un code terrain à son véritable titulaire. Les nouvelles archives alimenteront les rapports de cet agent. Un code ne doit jamais être transféré à une autre personne.</p>
      <form onSubmit={ev=>{ev.preventDefault();if(window.confirm('Confirmer que le code appartient bien à cet agent ?'))void mutate('asp_org_config_metiers','lier',{entreprise_id:e.id,code_id:code,membre_id:agent});}}>
       <label>Code terrain (nom, sans secret)<select required value={code} onChange={ev=>setCode(ev.target.value)}><option value="">Choisir</option>{data.codes.filter(c=>c.actif).map(c=><option key={c.id} value={c.id}>{c.nom}{c.lie?' · rattaché':''}</option>)}</select></label>
       <label>Compte agent nominatif<select required value={agent} onChange={ev=>setAgent(ev.target.value)}><option value="">Choisir</option>{data.agents.filter(a=>!choisi?.user_id||choisi.user_id===a.user_id).map(a=><option key={a.id} value={a.id}>{a.nom}</option>)}</select></label>
       <button className="btn primary" disabled={busy||!code||!agent}>Rattacher le code</button></form>
      {data.codes.filter(c=>c.lie).map(c=><article key={c.id} className="org-vd"><strong>{c.nom}</strong><p>{data.agents.find(a=>a.user_id===c.user_id)?.nom??'Affectation inactive'}</p><button className="btn" disabled={busy} onClick={()=>{if(window.confirm('Retirer le lien terrain ? Les rapports déjà enregistrés sont conservés.'))void mutate('asp_org_config_metiers','revoquer_lien',{entreprise_id:e.id,code_id:c.id});}}>Retirer le lien</button></article>)}
     </section>
     <section className="org-card"><h2>Archives à rattacher</h2><p>Les anciens PDF restent dans les archives historiques. Ne rattacher qu’après vérification de leur auteur.</p>
      <label>Rapport<select value={archive} onChange={ev=>setArchive(ev.target.value)}><option value="">Choisir un rapport</option>{data.archives_a_rattacher.map(x=><option key={x.id} value={x.id}>{x.titre} · {x.nom||'Nom absent'}</option>)}</select></label>
      {a&&<p>{data.codes.some(c=>c.id===a.code_id&&c.lie)?'Code lié à un compte nominatif. Vérifie que le PDF appartient bien à cet agent.':'Aucun rattachement actif ; vérifier son auteur avant import.'}</p>}
      <button className="btn primary" disabled={busy||!a||!data.codes.some(c=>c.id===a.code_id&&c.lie)} onClick={()=>{if(window.confirm('J’ai vérifié que ce PDF original appartient bien à la personne rattachée. Le rapport entrera dans la file de contrôle.'))void mutate('asp_org_config_metiers','importer_rapport',{entreprise_id:e.id,archive_id:archive,confirme:true});}}>Rattacher le rapport vérifié</button>
     </section>
   </>}
 </div>;
}

export function MetierPage({type,data,roles,uid,mois,setMois,busy,mutate,client,reload,onPrefill,initial,onInitialClose}:{type:ModuleMetier;data:MetiersData;roles:Attribution[];uid:string;mois:string;setMois:(m:string)=>void;busy:boolean;mutate:MutationMetier;client:SupabaseClient;reload:()=>void;onPrefill:(d:Dossier)=>void;initial?:Dossier|null;onInitialClose:()=>void}){
 const desktop=useDesktop();
 const [edition,setEdition]=useState<Dossier|'nouveau'|null>(initial?'nouveau':null),[cherche,setCherche]=useState(''),[etat,setEtat]=useState('tous'),[choisi,setChoisi]=useState('');
 const ds=data.dossiers.filter(d=>d.type===type),q=cherche.trim().toLocaleLowerCase('fr-FR');
 const visibles=ds.filter(d=>(etat==='tous'||d.statut===etat)&&(!q||[d.titre,d.agent_nom,d.chantier].some(s=>s.toLocaleLowerCase('fr-FR').includes(q))));
 const selection=visibles.find(d=>d.id===choisi)??visibles[0];
 const agents=ownAgent(roles);
 const creer=type==='planning'?roles.some(r=>r.role==='exploitation'):type!=='rapport'&&agents.length>0;
 const destinataires=type==='planning'?data.agents.filter(a=>roles.some(r=>r.actif&&r.role==='exploitation'&&r.agence_id===a.agence_id)):agents;
 const enAttente=ds.filter(d=>permissions(d,uid,roles).some(a=>!['modifier','soumettre','annuler_planning'].includes(a))).length;
 const heures=heuresExportables(ds.filter(d=>d.jour.startsWith(mois)),roles);
 const paieRole=type==='heures'&&roles.some(r=>r.role==='paie');
 const totalMin=heures.reduce((n,d)=>n+Number(d.donnees.minutes??0),0);
 const echeances=ds.filter(d=>d.statut==='valide'&&String(d.donnees.validite??'')<jour()).length;
 function exportHeures(){const cols=['Référence','Agent','Date','Chantier','Début','Fin','Pause (min)','Durée nette (min)','État'];const lignes=heures.map(d=>[d.id,d.agent_nom,d.jour,d.chantier,String(d.donnees.debut),String(d.donnees.fin),Number(d.donnees.pause_min),Number(d.donnees.minutes),ETATS[d.statut]]);download(new Blob(['\uFEFF'+[cols,...lignes].map(r=>r.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),`heures-${mois}-a-transmettre.csv`);}
 return <div className="org-vd-module" data-vue="metier">
  <section className="org-card org-overview"><div className="org-overview-head"><div className="saas-panel-title"><h2>{MODULES[type].nom}</h2></div><div className="org-overview-controls"><label>Mois<input type="month" value={mois} onChange={ev=>{if(ev.target.value){setEdition(null);setMois(ev.target.value);}}}/></label>
   {creer&&data.modules[type]&&<button className="btn primary" onClick={()=>setEdition('nouveau')}>+ {type==='planning'?'Planifier un service':'Créer une déclaration'}</button>}</div></div>
   {!data.modules[type]&&<p className="org-msg">Module suspendu : pas de nouvelle création, les dossiers existants restent consultables et traitables.</p>}
   {type==='rapport'&&<p className="saas-subtitle">Les PDF originaux de clôture sont alimentés par le code terrain rattaché. Les visas n’altèrent pas le PDF.</p>}
   {type==='incident'&&<p className="org-msg">En cas de danger, applique immédiatement les procédures et les alertes prévues sur le terrain. Ce registre QSE n’est pas un dispositif d’alerte d’urgence.</p>}
   {type==='habilitation'&&<p className="saas-subtitle">Contrôle documentaire : la qualification affichée ne délivre aucune habilitation réglementaire.</p>}
   <div className="saas-metrics org-metrics"><SaasMetric label="À traiter" value={enAttente} icon="list" accent={enAttente?'accent':''}/><SaasMetric label="Dossiers visibles" value={ds.length} icon="file"/><SaasMetric label={type==='habilitation'?'Échéances dépassées':'Finalisés / transmis'} value={type==='habilitation'?echeances:ds.filter(d=>['valide','transmis','traite'].includes(d.statut)).length} icon="check"/><SaasMetric label={type==='heures'?'Heures déclarées':'En attente de traitement'} value={type==='heures'?minutesTexte(ds.reduce((n,d)=>n+Number(d.donnees.minutes??0),0)):ds.filter(d=>['soumis','controle','en_traitement'].includes(d.statut)).length} icon="clock"/></div>
  </section>
  {paieRole&&<section className="org-card"><h2>Export des heures validées</h2><p>{heures.length} dossier(s) non transmis sur la période · {minutesTexte(totalMin)}. Le CSV n’effectue aucune paie et les éléments déjà transmis sont exclus.</p><button className="btn primary" disabled={!heures.length} onClick={exportHeures}>Exporter les heures à transmettre</button></section>}
  {type==='materiel'&&<TerrainNominatif key={[uid,data.entreprise_id,data.modules.materiel,...roles.filter(r=>r.entreprise_id===data.entreprise_id&&r.actif&&(r.role==='agent'||r.role==='exploitation')).map(r=>r.id).sort()].join(':')} data={data} roles={roles} uid={uid} client={client}/>}
  {type==='materiel'&&<section className="org-card"><h2>Matériel actuellement attribué</h2><p>Inventaire provenant des remises terrain liées au compte. Le transfert physique et sa signature restent dans le module matériel existant.</p>{data.materiel.length?<div className="saas-table-wrap"><table className="saas-table"><thead><tr><th>Équipement</th><th>Agent</th><th>Numéro</th><th>Échéance</th></tr></thead><tbody>{data.materiel.map(x=><tr key={x.id}><td>{x.nom}</td><td>{x.agent}</td><td>{x.numero||'—'}</td><td>{x.echeance?date(x.echeance):'—'}</td></tr>)}</tbody></table></div>:<p>Aucun matériel rattaché.</p>}</section>}
  {edition&&<FormMetier key={edition==='nouveau'?'new':edition.id} type={type} d={edition==='nouveau'?null:edition} initial={initial} agents={destinataires} mois={mois} mutate={mutate} busy={busy} onClose={()=>{setEdition(null);onInitialClose();}}/>}
  <section className="org-card org-list-card"><div className="saas-panel-title"><h2>{type==='planning'?'Services planifiés':'Dossiers'}</h2><span className="org-count">{visibles.length} résultat(s)</span></div><div className="org-filters"><label>Rechercher<input type="search" value={cherche} onChange={ev=>setCherche(ev.target.value)} placeholder="Agent, chantier, titre"/></label><label>État<select value={etat} onChange={ev=>setEtat(ev.target.value)}><option value="tous">Tous</option>{Object.entries(ETATS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
   {!visibles.length&&<p className="org-empty muted">Aucun dossier visible pour ce filtre.</p>}
   {desktop&&selection?<div className="org-table-detail"><div className="saas-table-wrap"><table className="saas-table"><thead><tr><th>Agent / jour</th><th>Objet</th><th>État</th><th>Détail</th></tr></thead><tbody>{visibles.map(d=><tr key={d.id} data-selected={selection.id===d.id}><td><strong>{d.agent_nom}</strong><small>{date(d.jour)}</small></td><td>{d.titre}<small>{d.chantier}</small></td><td><span className={'org-statut '+d.statut}>{ETATS[d.statut]}</span></td><td><button className="btn" aria-label={'Ouvrir '+d.titre} onClick={()=>setChoisi(d.id)}>Ouvrir</button></td></tr>)}</tbody></table></div><aside className="org-detail" aria-label="Détail du dossier"><DossierCard key={selection.id} d={selection} uid={uid} roles={roles} mutate={mutate} busy={busy} client={client} reload={reload} onEdit={()=>setEdition(selection)} onPrefill={()=>onPrefill(selection)}/></aside></div>:<div className="org-vd-cards">{visibles.map(d=><DossierCard key={d.id} d={d} uid={uid} roles={roles} mutate={mutate} busy={busy} client={client} reload={reload} onEdit={()=>setEdition(d)} onPrefill={()=>onPrefill(d)}/>)}</div>}
  </section>
 </div>;
}

function FormMetier({type,d,agents,mois,mutate,busy,onClose,initial}:{type:ModuleMetier;d:Dossier|null;agents:{id:string;nom:string}[];mois:string;mutate:MutationMetier;busy:boolean;onClose:()=>void;initial?:Dossier|null}){
 const src=d?.donnees??initial?.donnees??{},f=(k:string,def='')=>String(src[k]??def);
 // datetime-local = entered in Paris time; the browser date is converted to an explicit ISO timestamp.
 const local=(s:string)=>{if(!s)return '';const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(s));return parts.replace(' ','T');};
 const [id]=useState(()=>d?.id??crypto.randomUUID()),[membre,setMembre]=useState(agents[0]?.id??'');
 const [titre,setTitre]=useState(d?.titre??(initial?'Heures - '+initial.titre:'')),[chantier,setChantier]=useState(d?.chantier??initial?.chantier??'');
 const [j,setJ]=useState(d?.jour??(jour().startsWith(mois)?jour():mois+'-01'));
 const [debut,setDebut]=useState(local(f('debut'))),[fin,setFin]=useState(local(f('fin'))),[pause,setPause]=useState(type==='heures'?(d?f('pause_min','0'):'0'):f('pause_min','0')),[mission,setMission]=useState(f('mission','autre'));
 const [gravite,setGravite]=useState(f('gravite','information')),[description,setDescription]=useState(f('description')),[qualification,setQualification]=useState(f('qualification')),[validite,setValidite]=useState(f('validite')),[organisme,setOrganisme]=useState(f('organisme')),[demande,setDemande]=useState(f('demande','attribution')),[article,setArticle]=useState(f('article')),[note,setNote]=useState(f('note'));
 // Convert a Paris wall clock into explicit UTC without relying on the device's timezone.
 const [debutOffset,setDebutOffset]=useState<'auto'|'1'|'2'>('auto'),[finOffset,setFinOffset]=useState<'auto'|'1'|'2'>('auto');
 function parisIso(texte:string,offset:'auto'|'1'|'2'){
   if(!texte)return '';
   const nominal=Date.parse(texte+'Z');
   if(!Number.isFinite(nominal))return '';
   const candidats=[1,2].filter(h=>offset==='auto'||h===Number(offset)).map(h=>new Date(nominal-h*3600000)).filter(x=>local(x.toISOString())===texte);
   // Une heure d'hiver répétée requiert un choix explicite ; l'heure inexistante est refusée.
   return candidats.length===1?candidats[0].toISOString():'';
 }

 const [err,setErr]=useState('');
 async function submit(ev:FormEvent){ev.preventDefault();setErr('');const b=parisIso(debut,debutOffset),f2=parisIso(fin,finOffset);if(['heures','planning'].includes(type)&&(!b||!f2)){setErr('Horaires invalides ou ambigus en heure de Paris : préciser l’heure d’été ou d’hiver si nécessaire.');return;}
 const p={id,membre_id:membre,revision:d?.revision,type,titre,chantier,jour:j,debut:b,fin:f2,pause_min:Number(pause),mission,gravite,description,qualification,validite,organisme,demande,article,note};
 if(await mutate('asp_org_metier_action',d?'modifier':'creer',p))onClose();}
 return <section className="org-card org-editor"><h2>{d?'Modifier le dossier':type==='planning'?'Planifier un service':'Nouvelle déclaration'}</h2><form onSubmit={ev=>void submit(ev)}>
  {!d&&<label>{type==='planning'?'Agent affecté':'Mon affectation'}<select required value={membre} onChange={ev=>setMembre(ev.target.value)}>{agents.map(a=><option key={a.id} value={a.id}>{a.nom}</option>)}</select></label>}
  <label>Titre<input maxLength={160} required value={titre} onChange={ev=>setTitre(ev.target.value)}/></label><label>Chantier / affectation<input maxLength={160} value={chantier} onChange={ev=>setChantier(ev.target.value)}/></label>
  {['planning','heures'].includes(type)?<><p className="saas-subtitle">Horaires exprimés en heure de Paris.{initial?' Vérifie les heures réellement travaillées et la pause ; le planning n’est qu’une proposition.':''}</p><div className="org-grid"><label>Début<input type="datetime-local" value={debut} required onChange={ev=>setDebut(ev.target.value)}/></label><label>Fin<input type="datetime-local" value={fin} required onChange={ev=>setFin(ev.target.value)}/></label></div>
   <div className="org-grid"><label>Fuseau du début<select value={debutOffset} onChange={ev=>setDebutOffset(ev.target.value as typeof debutOffset)}><option value="auto">Automatique (Paris)</option><option value="1">UTC+1 (hiver)</option><option value="2">UTC+2 (été)</option></select></label><label>Fuseau de la fin<select value={finOffset} onChange={ev=>setFinOffset(ev.target.value as typeof finOffset)}><option value="auto">Automatique (Paris)</option><option value="1">UTC+1 (hiver)</option><option value="2">UTC+2 (été)</option></select></label></div>
   {type==='heures'&&<label>Pause (minutes)<input type="number" min="0" max="1440" step="1" value={pause} required onChange={ev=>setPause(ev.target.value)}/></label>}
   <label>Activité<select value={mission} onChange={ev=>setMission(ev.target.value)}>{['asp','pn','lam','s9','rso','chaine','autre'].map(x=><option key={x} value={x}>{x.toUpperCase()}</option>)}</select></label></>:<label>Date<input type="date" required value={j} onChange={ev=>setJ(ev.target.value)}/></label>}
  {type==='incident'&&<><label>Gravité déclarée<select value={gravite} onChange={ev=>setGravite(ev.target.value)}><option value="information">Information</option><option value="anomalie">Anomalie</option><option value="danger">Danger</option></select></label><label>Description<textarea required maxLength={2000} value={description} onChange={ev=>setDescription(ev.target.value)}/></label></>}
  {type==='habilitation'&&<><label>Qualification / habilitation<input required maxLength={120} value={qualification} onChange={ev=>setQualification(ev.target.value)}/></label><label>Date de validité déclarée<input type="date" required value={validite} onChange={ev=>setValidite(ev.target.value)}/></label><label>Organisme<input value={organisme} maxLength={160} onChange={ev=>setOrganisme(ev.target.value)}/></label><p className="saas-subtitle">Après avoir enregistré le brouillon, joins le justificatif avant envoi QSE.</p></>}
  {type==='materiel'&&<><label>Demande<select value={demande} onChange={ev=>setDemande(ev.target.value)}>{['attribution','retour','anomalie'].map(x=><option key={x}>{x}</option>)}</select></label><label>Article / matériel<input required maxLength={160} value={article} onChange={ev=>setArticle(ev.target.value)}/></label></>}
  {type!=='incident'&&type!=='habilitation'&&<label>Observation<textarea maxLength={500} value={note} onChange={ev=>setNote(ev.target.value)}/></label>}
  {err&&<p role="alert" className="org-msg">{err}</p>}<div className="org-actions"><button className="btn primary" disabled={busy||(!d&&!membre)}>{type==='planning'?'Enregistrer le planning':'Enregistrer le brouillon'}</button><button type="button" className="btn" onClick={onClose}>Fermer</button></div>
 </form></section>;
}

function DossierCard({d,uid,roles,mutate,busy,client,reload,onEdit,onPrefill}:{d:Dossier;uid:string;roles:Attribution[];mutate:MutationMetier;busy:boolean;client:SupabaseClient;reload:()=>void;onEdit:()=>void;onPrefill:()=>void}){
 const [commentaire,setCommentaire]=useState(''),[actionNote,setActionNote]=useState<ActionMetier|null>(null),[confirme,setConfirme]=useState(false),[pieceMsg,setPieceMsg]=useState(''),[pieceBusy,setPieceBusy]=useState(false);
 const actions=permissions(d,uid,roles);
 const p=d.donnees;
 const peutJoindre=d.agent_id===uid&&['brouillon','a_corriger'].includes(d.statut)&&aRole(d,roles,'agent');
 async function execute(a:ActionMetier){
   if(a==='modifier'){onEdit();return;}
   if(['corriger','traiter_qse','annuler_planning'].includes(a)||a==='valider'&&d.type==='habilitation'||a==='soumettre'&&d.type==='rapport'){setActionNote(a);return;}
   if(a==='soumettre'&&!confirme)return;
   await mutate('asp_org_metier_action',a,{id:d.id,revision:d.revision,confirme});
 }
 async function lecture(bucket:string,path:string,nom:string){setPieceBusy(true);setPieceMsg('');try{const {data,error}=await client.storage.from(bucket).download(path);if(error||!data)throw error??new Error('Fichier indisponible');download(data,nom);}catch(e){setPieceMsg(texte(e));}finally{setPieceBusy(false);}}
 async function joindre(f:File|null){if(!f)return;setPieceMsg('');if(f.size>10485760||!['application/pdf','image/jpeg','image/png'].includes(f.type)){setPieceMsg('PDF, JPEG ou PNG de 10 Mo maximum.');return;}setPieceBusy(true);
  try{
   const {data:reserve,error:r}=await client.rpc('asp_org_piece_action',{action:'reserver',p:{dossier_id:d.id,nom:f.name.slice(0,160),mime:f.type}});if(r)throw r;
   const {error:up}=await client.storage.from('asp-org-pieces').upload(reserve.chemin,f,{contentType:f.type,upsert:false});if(up)throw up;
   const {error:c}=await client.rpc('asp_org_piece_action',{action:'confirmer',p:{id:reserve.id}});if(c)throw c;reload();
  }catch(e){setPieceMsg(texte(e));}finally{setPieceBusy(false);}
 }
 return <article className="org-vd metier-dossier"><div className="org-ligne"><strong>{d.titre}</strong><span className={'org-statut '+d.statut}>{ETATS[d.statut]}</span></div><p>{d.agent_nom} · {date(d.jour)} {d.chantier&&'· '+d.chantier}</p>
   {['planning','heures'].includes(d.type)&&<p>{heure(String(p.debut))} → {heure(String(p.fin))} · {String(p.mission).toUpperCase()} {d.type==='heures'&&`· ${minutesTexte(Number(p.minutes))} (pause ${p.pause_min} min)`}</p>}
   {d.type==='incident'&&<p><b>{String(p.gravite)}</b> · {p.description}</p>}
   {d.type==='habilitation'&&<p>{p.qualification} · Validité déclarée : {date(String(p.validite))} {d.statut==='valide'&&String(p.validite)<jour()?'· Échéance dépassée':''} · {p.organisme}</p>}
   {d.type==='materiel'&&<p>{p.demande} · {p.article}</p>}
   {p.note&&<p>{p.note}</p>}{d.archive&&<button className="btn" disabled={pieceBusy} onClick={()=>void lecture('asp-archives',d.archive!.chemin,d.archive!.nom)}>Télécharger le PDF original</button>}
   {d.pieces.map(f=><p key={f.id}><button className="link-btn" disabled={pieceBusy} onClick={()=>void lecture('asp-org-pieces',f.chemin,f.nom)}><Icon name="file" size={16}/> {f.nom}</button></p>)}
   {peutJoindre&&<label>Ajouter un justificatif (PDF/PNG/JPEG)<input type="file" accept="application/pdf,image/png,image/jpeg" disabled={pieceBusy||busy} onChange={ev=>{void joindre(ev.target.files?.[0]??null);}}/></label>}
   {pieceMsg&&<p className="org-msg" role="status">{pieceMsg}</p>}
   {actions.includes('soumettre')&&<label className="org-check"><input type="checkbox" checked={confirme} onChange={ev=>setConfirme(ev.target.checked)}/> Je confirme l’exactitude des éléments transmis.</label>}
   <div className="org-actions">{actions.map(a=><button key={a} className={'btn '+(['valider','controler','soumettre','prendre_qse'].includes(a)?'primary':'')} disabled={busy||pieceBusy||(a==='soumettre'&&!confirme)} onClick={()=>void execute(a)}>{ACTIONS[a]}</button>)}
   {d.type==='planning'&&d.agent_id===uid&&d.statut==='planifie'&&aRole(d,roles,'agent')&&<button className="btn" onClick={onPrefill}>Préremplir mes heures</button>}</div>
   {actionNote&&<form onSubmit={async ev=>{ev.preventDefault();if(await mutate('asp_org_metier_action',actionNote,{id:d.id,revision:d.revision,commentaire,confirme})){setActionNote(null);setCommentaire('');}}}><label>{actionNote==='soumettre'?'Avenant de correction (PDF original conservé)':'Motif / action réalisée'}<textarea required maxLength={1000} value={commentaire} onChange={ev=>setCommentaire(ev.target.value)}/></label><div className="org-actions"><button className="btn primary" disabled={busy||!commentaire.trim()}>Confirmer l’action</button><button className="btn" type="button" onClick={()=>setActionNote(null)}>Annuler</button></div></form>}
   <details><summary>Historique ({d.journal.length})</summary><ol className="org-journal">{d.journal.map((ev,i)=><li key={i}><strong>{TITRES[ev.action]??ev.action}</strong> · {ev.acteur} · {new Date(ev.instant).toLocaleString('fr-FR')}{ev.commentaire&&<p>{ev.commentaire}</p>}</li>)}</ol></details>
 </article>;
}
