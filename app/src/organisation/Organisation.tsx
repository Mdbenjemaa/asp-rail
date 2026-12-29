import { lazy,Suspense,useEffect, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { sb, fermerSessionSaas } from '../admin/client';
import { actions, csvVD, exportables, LIBELLES_ROLES, STATUTS, type ActionVD, type Attribution, type Entreprise, type Espace, type RoleOrg, type VD } from './modele';
import { Icon } from '../components/parts';
import { SaasBrand, SaasMetric, SaasStatusBar } from '../saas/ui';
import { useDesktop } from '../saas/useDesktop';
import { MetiersOverview,MetierPage,ModulesConfig,type MutationMetier } from './Metiers';
import { MODULES,type ModuleMetier,type MetiersData,type Dossier } from './metiers-modele';
import './organisation.css';
import './saas-organisation.css';

const EUR = (v: number) => v.toLocaleString('fr-FR',{style:'currency',currency:'EUR'});
const JOUR = () => new Date().toLocaleDateString('sv', {timeZone:'Europe/Paris'});
const MOIS = () => JOUR().slice(0,7);
const texte = (e: unknown) => e && typeof e==='object' && 'message' in e ? String(e.message) : 'Le serveur ne répond pas. Réessaie avec du réseau.';
const DaprExtension=lazy(()=>import('../dapr/DaprExtension'));
type VueOrg = 'dapr' | 'vd' | 'mes' | 'validations' | 'paie' | 'org' | 'modules' | ModuleMetier;
type Mutation = (rpc: 'asp_org_gerer'|'asp_org_deplacement', action: string,p: Record<string,unknown>)=>Promise<boolean>;
const TITRES: Record<string,string> = { creer:'Brouillon créé', modifier:'Déclaration corrigée', soumettre:'Déclaration confirmée et envoyée', controler:'Contrôle du chef', valider:'Validation exploitation', corriger:'Correction demandée', transmettre:'Transmis à la paie', payer:'Marqué payé' };
const BOUTONS: Record<ActionVD,string> = { modifier:'Modifier',soumettre:'Confirmer et envoyer',controler:'Contrôler et transmettre',valider:'Valider pour la paie',corriger:'Demander une correction',transmettre:'Marquer transmis',payer:'Marquer payé' };
function date(d: string) { return d.slice(0,10).split('-').reverse().join('/'); }

export default function Organisation({ onExit }: {onExit:()=>void}) {
  const [session,setSession] = useState<Session|null>(null);
  const [initial,setInitial] = useState(true);
  const [recovery,setRecovery] = useState(() => /type=recovery/.test(location.hash));
  const [erreur,setErreur] = useState('');
  useEffect(()=>{
    let actif=true;
    const s=sb();
    const sub=s.auth.onAuthStateChange((event, sess)=>{
      if (!actif) return;
      if(event==='PASSWORD_RECOVERY') setRecovery(true);
      setSession(sess); setInitial(false);
    });
    s.auth.getSession().then(({data,error})=>{ if(actif){setSession(data.session);setInitial(false);if(error)setErreur(error.message);} }).catch(()=>{if(actif){setInitial(false);setErreur('Connexion indisponible.');}});
    return ()=>{actif=false;sub.data.subscription.unsubscribe();};
  },[]);
  const quitter=async()=>{setSession(null);try{await fermerSessionSaas();}finally{onExit();}};
  if(initial) return <main className="gate"><p role="status">Connexion…</p></main>;
  if(!session || recovery) return <Connexion recovery={recovery} onRecoveryDone={()=>setRecovery(false)} onExit={()=>void quitter()} message={erreur}/>;
  return <EspaceConnecte key={session.user.id} uid={session.user.id} email={session.user.email??''} onExit={()=>void quitter()} onLogout={()=>{void fermerSessionSaas().finally(()=>setSession(null));}}/>;
}

function Connexion({ recovery,onRecoveryDone,onExit,message }: {recovery:boolean;onRecoveryDone:()=>void;onExit:()=>void;message:string}){
  const [email,setEmail]=useState(''), [mdp,setMdp]=useState(''),[mode,setMode]=useState<'connexion'|'creation'|'reset'>('connexion'),[busy,setBusy]=useState(false),[msg,setMsg]=useState(message);
  const retour=`${location.origin}${import.meta.env.BASE_URL}?gestion=1`;
  async function submit(e:FormEvent){
    e.preventDefault();setBusy(true);setMsg('');
    try{
      if(recovery){const {error}=await sb().auth.updateUser({password:mdp});if(error)throw error;onRecoveryDone();}
      else if(mode==='creation'){const {data,error}=await sb().auth.signUp({email:email.trim().toLowerCase(),password:mdp,options:{emailRedirectTo:retour}});if(error)throw error;setMsg(data.session?'Compte créé. Demande à ton administrateur de t’affecter un rôle.':'Vérifie ton e-mail, puis demande à ton administrateur une affectation.');}
      else if(mode==='reset'){const {error}=await sb().auth.resetPasswordForEmail(email.trim().toLowerCase(),{redirectTo:retour});if(error)throw error;setMsg('Si le compte existe, un lien de réinitialisation t’a été envoyé.');}
      else {const {error}=await sb().auth.signInWithPassword({email:email.trim().toLowerCase(),password:mdp});if(error)throw error;}
    }catch(e){setMsg(texte(e));}finally{setBusy(false);}
  }
  return <main className="gate admin saas-login">
    <aside className="saas-login-hero" aria-label="ASP Rail professionnel">
      <SaasBrand sub="Plateforme ferroviaire professionnelle"/>
      <div><p className="saas-kicker" style={{color:'#ffc400'}}>GESTION D’ENTREPRISE</p><h2>Le terrain et la gestion, dans un même espace.</h2></div>
      <p>Un accès nominatif à tes équipes, aux déplacements et aux validations selon ton périmètre.</p>
      <ul className="saas-login-features"><li><Icon name="people" size={22}/> Organisation par agence et équipe</li><li><Icon name="list" size={22}/> Déclarations et contrôles hiérarchiques</li><li><Icon name="file" size={22}/> Relevés et historique de traitement</li></ul>
    </aside>
    <div className="gate-card org-login">
    <img src={`${import.meta.env.BASE_URL}icon-192.png`} width={56} height={56} alt=""/>
    <h1>Espace professionnel</h1><p>Organisation, voyages de détente et frais kilométriques.</p>
    <p className="muted small">Compte nominatif obligatoire. Ton code terrain ne donne pas accès aux frais ou à la gestion.</p>
    <form onSubmit={e=>void submit(e)}>
      {!recovery&&<label>E-mail<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>}
      {(recovery||mode!=='reset')&&<label>{recovery?'Nouveau mot de passe':'Mot de passe'}<input type="password" autoComplete={recovery||mode==='creation'?'new-password':'current-password'} required minLength={recovery||mode==='creation'?12:undefined} value={mdp} onChange={e=>setMdp(e.target.value)}/></label>}
      <button className="btn primary wide" disabled={busy}>{busy?'Patiente…':recovery?'Enregistrer le mot de passe':mode==='creation'?'Créer mon compte':mode==='reset'?'Envoyer le lien':'Se connecter'}</button>
    </form>
    {msg&&<p role="status" className="org-msg">{msg}</p>}
    {!recovery&&<div className="org-actions"><button className="link-btn" onClick={()=>{setMode(mode==='connexion'?'creation':'connexion');setMsg('');}}>{mode==='connexion'?'Créer un compte nominatif':'Revenir à la connexion'}</button><button className="link-btn" onClick={()=>{setMode('reset');setMsg('');}}>Mot de passe oublié</button></div>}
    <button className="link-btn" onClick={onExit}>← Revenir à l’appli</button>
  </div></main>;
}

function EspaceConnecte({uid,email,onExit,onLogout}:{uid:string;email:string;onExit:()=>void;onLogout:()=>void}){
  const [snapshot,setSnapshot]=useState<{cle:string;data:Espace|null}|null>(null),[mois,setMois]=useState(MOIS),[entreprise,setEntreprise]=useState(''),[version,setVersion]=useState(0);
  const [msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[tab,setTab]=useState<VueOrg>('vd');
  const [metierSnapshot,setMetierSnapshot]=useState<{cle:string;data:MetiersData|null}|null>(null);
  const [prefill,setPrefill]=useState<Dossier|null>(null);
  const cle=uid+':'+mois+':'+version;
  const chargement=snapshot?.cle!==cle;
  const d=chargement?null:snapshot.data;
  useEffect(()=>{
    let actif=true;
    sb().rpc('asp_org_espace',{mois:mois+'-01'}).then(({data,error})=>{
      if(!actif)return;
      if(error){setMsg(texte(error));setSnapshot({cle,data:null});}
      else if(data?.user_id===uid) setSnapshot({cle,data:data as Espace});
      else {setMsg('Session invalide. Reconnecte-toi.');setSnapshot({cle,data:null});}
    },()=>{if(actif){setMsg('Le serveur ne répond pas. Les données ne sont pas conservées hors ligne.');setSnapshot({cle,data:null});}});
    return ()=>{actif=false;};
  },[uid,mois,cle]);
  useEffect(()=>{
    // Recontrôle au retour au premier plan, y compris les révocations.
    const actualiser=()=>{if(document.visibilityState==='visible')setVersion(v=>v+1);};
    document.addEventListener('visibilitychange',actualiser);
    return ()=>document.removeEventListener('visibilitychange',actualiser);
  },[]);
  const e=d?.entreprises.find(x=>x.id===entreprise)??d?.entreprises[0];
  const roles=d?.roles.filter(r=>r.entreprise_id===e?.id)??[];
  const vds=d?.vd.filter(v=>v.entreprise_id===e?.id)??[];
  const metierCle=e?uid+':'+e.id+':'+mois+':'+version:'';
  const metiers=metierSnapshot?.cle===metierCle?metierSnapshot.data:null;
  const entId=e?.id;
  useEffect(()=>{
    if(!entId)return;
    let actif=true;
    sb().rpc('asp_org_metiers',{entreprise:entId,mois:mois+'-01'}).then(({data,error})=>{
      if(!actif)return;
      setMetierSnapshot({cle:metierCle,data:!error&&data?.entreprise_id===entId?data as MetiersData:null});
    },()=>{if(actif)setMetierSnapshot({cle:metierCle,data:null});});
    return()=>{actif=false;};
  },[entId,mois,metierCle]);
  const mutateMetier:MutationMetier=async(rpc,action,p)=>{
    if(busy)return false;
    setBusy(true);setMsg('');
    try{const {error}=await sb().rpc(rpc,{action,p});if(error)throw error;setMsg('Action enregistrée.');if(action==='creer')setPrefill(null);setVersion(v=>v+1);return true;}
    catch(e){setMsg(texte(e));if(e&&typeof e==='object'&&'code' in e&&['42501','40001'].includes(String(e.code)))setVersion(v=>v+1);return false;}
    finally{setBusy(false);}
  };
  const changerVue=(v:VueOrg)=>{setPrefill(null);setTab(v);};
  const mutate:Mutation=async(rpc,action,p)=>{
    if(busy)return false;
    setBusy(true);setMsg('');
    try{
      const {error}=await sb().rpc(rpc,{action,p});if(error)throw error;
      setMsg(TITRES[action]??'Modification enregistrée.');setVersion(v=>v+1);return true;
    }catch(e){setMsg(texte(e));if(e&&typeof e==='object'&&'code' in e&&['42501','40001'].includes(String(e.code)))setVersion(v=>v+1);return false;}finally{setBusy(false);}
  };
  const role=(r:RoleOrg)=>roles.some(x=>x.role===r&&x.actif);
  const aTraiter=vds.filter(v=>actions(v,uid,roles).some(a=>['controler','valider','corriger'].includes(a))).length;
  const enPaie=exportables(vds,roles).filter(v=>v.statut==='valide').length;
  const nav: {id:VueOrg;label:string;icon:string;badge?:number}[]=[{id:'vd',label:'Tableau de bord',icon:'home'}];
  if(role('agent')) nav.push({id:'mes',label:'Mes déplacements',icon:'map'});
  if(role('chef')||role('exploitation')) nav.push({id:'validations',label:'Validations',icon:'check',badge:aTraiter});
  if(role('paie')) nav.push({id:'paie',label:'Paie et exports',icon:'file',badge:enPaie});
  if(metiers){
    for(const t of Object.keys(MODULES) as ModuleMetier[]){
      if(MODULES[t].roles.some(r=>role(r)))nav.push({id:t,label:MODULES[t].nom,icon:MODULES[t].icon});
    }
    if(e?.admin||e?.plateforme)nav.push({id:'modules',label:'Accès aux modules',icon:'sliders'});
  }
  if(role('agent')||role('chef')||role('exploitation')||e?.admin||e?.plateforme) nav.push({id:'dapr',label:'DAPR Dispatch',icon:'tool'});
  if(e?.admin)nav.push({id:'org',label:'Organisation',icon:'people'});
  const vue=nav.some(n=>n.id===tab)?tab:'vd';
  const vdActif=role('agent')||role('chef')||role('exploitation')||role('paie');
  const vueMetier=(Object.keys(MODULES) as ModuleMetier[]).find(t=>t===vue);
  const titreVue=vue==='dapr'?'DAPR Dispatch':vueMetier?MODULES[vueMetier].nom:vue==='modules'?'Gestion des modules':vue==='org'?'Organisation et accès':vue==='mes'?'Mes déplacements':vue==='validations'?'File de validation':vue==='paie'?'Paie et exports':'Tableau de bord';
  return <div className={'org saas-org '+(vue==='dapr'?'org-layout-dapr':'')}>
    <aside className="org-sidebar saas-side">
      <div className="org-sidebar-brand"><SaasBrand sub="Espace professionnel"/></div>
      <div className="org-sidebar-tenant"><span className="saas-kicker">Entreprise active</span><strong>{e?.nom??'ASP Rail'}</strong><small>{e?.admin?'Administration':roles.map(r=>LIBELLES_ROLES[r.role]).filter((r,i,a)=>a.indexOf(r)===i).join(' · ')||'Compte nominatif'}</small></div>
      {d&&e&&<nav className="org-tabs saas-side-nav" aria-label="Espace professionnel">{nav.map(n=><button key={n.id} className={'saas-side-btn '+(vue===n.id?'on':'')} aria-current={vue===n.id?'page':undefined} onClick={()=>changerVue(n.id)}><Icon name={n.icon} size={20}/><span>{n.label}</span>{!!n.badge&&<span className="saas-badge">{n.badge}</span>}</button>)}</nav>}
      <div className="org-side-footer saas-side-footer"><button className="saas-side-btn" onClick={onExit}><Icon name="map" size={20}/> Espace terrain</button>{e?.admin&&<a className="saas-side-btn" href="#admin"><Icon name="sliders" size={20}/> Administration terrain</a>}<small>Accès vérifié par compte nominatif</small></div>
    </aside>
    <header className="org-head">
      <img src={`${import.meta.env.BASE_URL}icon-192.png`} width={42} height={42} alt=""/>
      <div><span className="org-head-kicker saas-kicker">Gestion professionnelle</span><h1>Mon espace professionnel</h1><small>{email}</small></div>
      {d&&e&&<label className="org-tenant-switch">Entreprise<select value={e.id} onChange={ev=>{setEntreprise(ev.target.value);changerVue('vd');}}>{d.entreprises.map(x=><option key={x.id} value={x.id}>{x.nom}</option>)}</select></label>}
      <button className="org-reload btn" disabled={chargement||busy} onClick={()=>setVersion(v=>v+1)}><Icon name="clock" size={18}/><span>Actualiser</span></button>
      <button className="link-btn" onClick={onLogout}>Déconnexion</button>
    </header>
    <main>
      <button className="link-btn org-mobile-back" onClick={onExit}>← Retour au terrain</button>
      {msg&&<p className="org-msg" role="status">{msg}</p>}
      {chargement&&<p role="status">Chargement sécurisé…</p>}
      {!chargement&&!d&&<p>Impossible de charger l’espace. Vérifie la connexion et réessaie.</p>}
      {d&&!e&&<section className="org-card"><h2>En attente d’affectation</h2><p>Ton compte est connecté. L’administrateur de ton entreprise doit l’associer à une agence, une équipe et un rôle.</p></section>}
      {d&&e&&<>
        {vue!=='dapr'&&<div className="org-page-context"><div><p className="saas-kicker">Espace {e.nom}</p><h2>{titreVue}</h2><p>Les données affichées sont limitées à tes affectations et droits.</p></div><div className="org-roles" aria-label="Mes rôles">{e.admin&&<span>Administration entreprise</span>}{roles.map(r=><span key={r.id}>{LIBELLES_ROLES[r.role]} · {d.agences.find(a=>a.id===r.agence_id)?.nom}{r.equipe_id?' / '+(d.equipes.find(q=>q.id===r.equipe_id)?.nom??''):''}</span>)}</div></div>}
        {vue==='vd'&&nav.some(n=>n.id==='dapr')&&<section className="org-card"><div className="saas-panel-title"><h2>Extension DAPR Dispatch</h2><button className="btn primary" onClick={()=>changerVue('dapr')}>Ouvrir DAPR</button></div><p>Planning, équipes, mouvements de boîtiers et preuves de mission depuis le même compte ASP Rail.</p></section>}
        {vue==='vd'&&metiers&&<MetiersOverview data={metiers} roles={roles} uid={uid} onOpen={changerVue}/>}
        {vue==='dapr'?<Suspense fallback={<p role="status">Chargement DAPR…</p>}><DaprExtension key={e.id} e={e} agences={d.agences} equipes={d.equipes} roles={roles} uid={uid}/></Suspense>
          :vue==='modules'&&metiers&&(e.admin||e.plateforme)?<ModulesConfig key={e.id} e={e} data={metiers} busy={busy} mutate={mutateMetier}/>
          :vueMetier&&metiers?<MetierPage key={e.id+':'+vueMetier} type={vueMetier} data={metiers} roles={roles} uid={uid} mois={mois} setMois={setMois} busy={busy} mutate={mutateMetier} client={sb()} reload={()=>setVersion(v=>v+1)} onPrefill={x=>{setPrefill(x);setTab('heures');}} initial={prefill} onInitialClose={()=>setPrefill(null)}/>
          :vue==='org'&&e.admin?<Gestion key={e.id} e={e} d={d} busy={busy} mutate={mutate}/>
          :vue==='vd'&&!vdActif?(e.admin?<OrgAdminOverview e={e} d={d} onOrganisation={()=>changerVue('org')}/>
            :e.plateforme?<section className="org-card"><h2>Administration de la plateforme</h2><p>Gérer les modules par entreprise sans ouvrir les dossiers nominatifs.</p>{metiers&&<button className="btn primary" onClick={()=>changerVue('modules')}>Configurer les modules</button>}</section>
            :!metiers?<section className="org-card"><h2>Espace professionnel</h2><p>Les modules métiers sont indisponibles pour le moment.</p></section>:null)
          :<VDPage key={e.id+':'+vue} vue={vue} moduleActif={metiers?.modules.vd!==false} e={e} d={d} uid={uid} roles={roles} vds={vds} mois={mois} setMois={setMois} mutate={mutate} busy={busy}/>}
      </>}
      <p className="muted small org-disclaimer">Les validations sont administratives. Elles ne remplacent ni les règles de sécurité ferroviaire ni les documents de référence.</p>
    </main>
  </div>;
}

function OrgAdminOverview({e,d,onOrganisation}:{e:Entreprise;d:Espace;onOrganisation:()=>void}){
  const agences=d.agences.filter(a=>a.entreprise_id===e.id);
  const equipes=d.equipes.filter(q=>q.entreprise_id===e.id);
  const membres=d.membres.filter(m=>m.entreprise_id===e.id&&m.actif);
  const rows=Object.entries(LIBELLES_ROLES).map(([role,label],i)=>({label,count:membres.filter(m=>m.role===role).length,color:['blue','amber','indigo','grey','green'][i]}));
  return <div className="org-vd-module">
    <section className="org-card"><div className="saas-panel-title"><h2>Organisation de l’entreprise</h2><button className="btn primary" onClick={onOrganisation}>Gérer l’organisation</button></div><p className="saas-subtitle">Structure et droits du compte administrateur. Les déclarations financières nécessitent un rôle dédié.</p>
    <div className="saas-metrics org-metrics" aria-label="Indicateurs organisation">
      <SaasMetric label="Agences" value={agences.length} icon="map"/>
      <SaasMetric label="Équipes" value={equipes.length} icon="people"/>
      <SaasMetric label="Attributions actives" value={membres.length} icon="check"/>
      <SaasMetric label="Barème VD" value={e.taux===null?'À définir':e.taux.toLocaleString('fr-FR')+' €/km'} icon="sliders" accent={e.taux===null?'accent':''}/>
    </div></section>
    <div className="org-kpi-row"><section className="org-card"><h2>Rôles attribués</h2><p className="saas-subtitle">Une personne peut avoir plusieurs attributions.</p><SaasStatusBar label="Rôles attribués" rows={rows}/></section><section className="org-card"><h2>Accès rapides</h2><p>Créer une agence, affecter une équipe ou gérer les comptes nominatifs.</p><button className="btn primary wide" onClick={onOrganisation}>Ouvrir les paramètres d’organisation</button><a className="btn wide org-link" href="#admin">Administration terrain</a></section></div>
  </div>;
}

function VDPage({vue,moduleActif,e,d,uid,roles,vds,mois,setMois,mutate,busy}:{vue:VueOrg;moduleActif:boolean;e:Entreprise;d:Espace;uid:string;roles:Attribution[];vds:VD[];mois:string;setMois:(m:string)=>void;mutate:Mutation;busy:boolean}){
  const [edition,setEdition]=useState<VD|'nouveau'|null>(null),[filtre,setFiltre]=useState<'tous'|'moi'|'a_traiter'>('tous');
  const [cherche,setCherche]=useState(''),[statut,setStatut]=useState('tous'),[choisi,setChoisi]=useState('');
  const desktop=useDesktop();
  const agents=roles.filter(r=>r.role==='agent');
  const paie=exportables(vds,roles);
  const aTransmettre=paie.filter(v=>v.statut==='valide');
  const file=vds.filter(v=>vue==='mes'?v.agent_id===uid:vue==='validations'?actions(v,uid,roles).some(a=>['controler','valider','corriger'].includes(a)):vue==='paie'?paie.includes(v):true);
  const q=cherche.trim().toLocaleLowerCase('fr-FR');
  const visibles=file.filter(v=>filtre==='tous'||(filtre==='moi'?v.agent_id===uid:actions(v,uid,roles).some(a=>!['modifier','soumettre'].includes(a))))
    .filter(v=>statut==='tous'||v.statut===statut)
    .filter(v=>!q||[v.agent_nom,v.chantier,v.depart,v.destination].some(s=>s.toLocaleLowerCase('fr-FR').includes(q)));
  const selection=visibles.find(v=>v.id===choisi)??visibles[0];
  const actionsN=file.filter(v=>actions(v,uid,roles).some(a=>!['modifier','soumettre'].includes(a))).length;
  const moi=file.filter(v=>v.agent_id===uid);
  const enAttente=moi.filter(v=>['soumis','controle','valide','transmis'].includes(v.statut)).length;
  const totalKm=file.reduce((n,v)=>n+v.km,0);
  const showPaie=roles.some(r=>r.role==='paie')&&(vue==='vd'||vue==='paie');
  const showAgent=agents.length>0&&(vue==='vd'||vue==='mes');
  const counts=[
    {label:'Brouillons / corrections',count:file.filter(v=>['brouillon','a_corriger'].includes(v.statut)).length,color:'grey'},
    {label:'À contrôler',count:file.filter(v=>v.statut==='soumis').length,color:'amber'},
    {label:'À valider',count:file.filter(v=>v.statut==='controle').length,color:'blue'},
    {label:'Validés / transmis',count:file.filter(v=>['valide','transmis'].includes(v.statut)).length,color:'indigo'},
    {label:'Payés',count:file.filter(v=>v.statut==='paye').length,color:'green'},
  ];
  function exportCSV(selection:VD[],suffix:string){
    const url=URL.createObjectURL(new Blob([csvVD(selection)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`VD-${mois}-${suffix}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className="org-vd-module" data-vue={vue}>
    <section className="org-card org-overview">
      <div className="org-overview-head"><div className="saas-panel-title"><div><h2>Voyages de détente</h2><p className="saas-subtitle">Déclaration → contrôle du chef → validation exploitation → paie.</p></div></div>
        <div className="org-overview-controls"><label className="org-month">Mois<input type="month" value={mois} onChange={ev=>{if(ev.target.value){setEdition(null);setMois(ev.target.value);}}}/></label>{showAgent&&moduleActif&&<button className="btn primary org-declare" onClick={()=>setEdition('nouveau')}>+ Déclarer un VD</button>}</div>
      </div>
      {!moduleActif&&<p className="org-msg">Module VD suspendu : pas de nouvelle déclaration, traitement des dossiers existants conservé.</p>}
      {showAgent&&<p className="org-rate-note">{e.taux===null?'Aucun barème configuré : brouillons possibles, envoi bloqué.':`Barème actuel : ${e.taux.toLocaleString('fr-FR')} €/km. Montant figé à la confirmation.`}</p>}
      <div className="saas-metrics org-metrics" aria-label="Indicateurs des déclarations">
        <SaasMetric label="À traiter" value={actionsN} icon="list" accent={actionsN?'accent':''} description="Actions qui me sont autorisées"/>
        {showAgent?<SaasMetric label="Mes VD en cours" value={enAttente} icon="clock" description="Mes déclarations envoyées"/>:showPaie?<SaasMetric label="À transmettre" value={aTransmettre.length} icon="file" description="Dossiers validés, non transmis"/>:<SaasMetric label={roles.some(r=>r.role==='chef')?'En attente de contrôle':'En attente de validation'} value={file.filter(v=>v.statut===(roles.some(r=>r.role==='chef')?'soumis':'controle')).length} icon="clock" description="Dans cette file"/>}
        <SaasMetric label="Visibles ce mois" value={file.length} icon="file" description="Dans mon périmètre"/>
        <SaasMetric label="Distance déclarée" value={totalKm.toLocaleString('fr-FR')+' km'} icon="map" description="Dossiers affichés avant filtres"/>
      </div>
      {!roles.some(r=>['agent','chef','exploitation','paie'].includes(r.role))&&<p>Le rôle actuel ne donne pas accès aux déclarations individuelles.</p>}
    </section>
    {(vue==='vd'||showPaie)&&<div className="org-kpi-row">
      {vue==='vd'&&<section className="org-card org-state-card"><h2>Répartition des statuts</h2><p className="saas-subtitle">Déclarations du mois dans cette vue.</p><SaasStatusBar label="Répartition des statuts" rows={counts}/></section>}
      {showPaie&&<section className="org-card org-paie-card"><div className="org-paie-info"><span className="saas-kicker">À transmettre à la paie</span><h2>{EUR(aTransmettre.reduce((n,v)=>n+(v.montant??0),0))}</h2><p>{aTransmettre.length} dossier(s) validé(s) à transmettre. Les dossiers déjà transmis ou payés sont exclus.</p><p className="saas-subtitle">Total historique validé, transmis ou payé : {EUR(paie.reduce((n,v)=>n+(v.montant??0),0))}</p></div><div className="org-paie-actions"><button className="btn primary wide" disabled={!aTransmettre.length} onClick={()=>exportCSV(aTransmettre,'a-transmettre')}>Exporter les VD à transmettre</button><button className="btn wide" disabled={!paie.length} onClick={()=>exportCSV(paie,'historique')}>Exporter le relevé mensuel (historique)</button></div></section>}
    </div>}
    {edition&&<div className="org-editor"><FormVD key={edition==='nouveau'?'new':edition.id} vd={edition==='nouveau'?null:edition} agents={agents} d={d} mois={mois} busy={busy} mutate={mutate} onClose={()=>setEdition(null)}/></div>}
    <section className="org-card org-list-card">
      <div className="saas-panel-title"><h2>Déclarations du mois</h2><span className="org-count">{visibles.length} résultat(s)</span></div>
      <div className="org-filters"><label>Rechercher<input type="search" placeholder="Agent, chantier, trajet" value={cherche} onChange={ev=>setCherche(ev.target.value)}/></label><label>Afficher<select value={filtre} onChange={ev=>setFiltre(ev.target.value as typeof filtre)}><option value="tous">Toutes celles que je peux voir</option><option value="moi">Mes déclarations</option><option value="a_traiter">À traiter par moi</option></select></label>
      <label>Statut<select value={statut} onChange={ev=>setStatut(ev.target.value)}><option value="tous">Tous les statuts</option>{Object.entries(STATUTS).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label></div>
      {visibles.length===0&&<p className="muted org-empty">Aucune déclaration accessible pour ce filtre.</p>}
      {desktop&&selection?<div className="org-table-detail">
        <div className="saas-table-wrap"><table className="saas-table" aria-label="Déclarations de voyages de détente"><thead><tr><th>Agent / date</th><th>Trajet</th><th>Km</th><th>Montant</th><th>Statut</th><th>Action</th></tr></thead><tbody>
          {visibles.map(v=><tr key={v.id} data-selected={v.id===selection.id}><td><strong>{v.agent_nom}</strong><small>{date(v.jour)}</small></td><td>{v.depart} → {v.destination}<small>{v.chantier}</small></td><td>{v.km.toLocaleString('fr-FR')}</td><td>{v.montant===null?'—':EUR(v.montant)}</td><td><span className={'org-statut '+v.statut}>{STATUTS[v.statut]}</span></td><td><button className="btn" aria-label={`Ouvrir la déclaration de ${v.agent_nom} du ${date(v.jour)}`} onClick={()=>setChoisi(v.id)}>Ouvrir</button></td></tr>)}
        </tbody></table></div>
        <aside className="org-detail" aria-label="Détail de la déclaration sélectionnée"><h3>Détail du dossier</h3><VDCard key={selection.id} v={selection} uid={uid} roles={roles} busy={busy} mutate={mutate} onEdit={()=>setEdition(selection)}/></aside>
      </div>:<div className="org-vd-cards">{visibles.map(v=><VDCard key={v.id} v={v} uid={uid} roles={roles} busy={busy} mutate={mutate} onEdit={()=>setEdition(v)}/>)}</div>}
    </section>
  </div>;
}

function FormVD({vd,agents,d,mois,busy,mutate,onClose}:{vd:VD|null;agents:Attribution[];d:Espace;mois:string;busy:boolean;mutate:Mutation;onClose:()=>void}){
  const [membre,setMembre]=useState(agents[0]?.id??''),[jour,setJour]=useState(vd?.jour??(MOIS()===mois?JOUR():mois+'-01')),[retour,setRetour]=useState(vd?.retour??'');
  const [chantier,setChantier]=useState(vd?.chantier??''),[depart,setDepart]=useState(vd?.depart??''),[destination,setDestination]=useState(vd?.destination??''),[vehicule,setVehicule]=useState(vd?.vehicule??'Voiture personnelle'),[km,setKm]=useState(vd?String(vd.km):''),[note,setNote]=useState(vd?.note??'');
  const [id]=useState(()=>vd?.id??crypto.randomUUID());
  async function soumettre(e:FormEvent){e.preventDefault();const p={id,membre_id:membre,revision:vd?.revision,jour,retour,chantier,depart,destination,vehicule,km:Number(km),note};if(await mutate('asp_org_deplacement',vd?'modifier':'creer',p))onClose();}
  return <section className="org-card"><h2>{vd?'Corriger ma déclaration':'Nouvelle déclaration VD'}</h2><form onSubmit={e=>void soumettre(e)}>
    {!vd&&<label>Équipe<select value={membre} onChange={e=>setMembre(e.target.value)}>{agents.map(r=><option key={r.id} value={r.id}>{d.equipes.find(q=>q.id===r.equipe_id)?.nom??r.nom}</option>)}</select></label>}
    <div className="org-grid"><label>Date aller<input type="date" required value={jour} onChange={e=>setJour(e.target.value)}/></label><label>Date retour (si aller-retour)<input type="date" min={jour} value={retour} onChange={e=>setRetour(e.target.value)}/></label></div>
    <label>Chantier / affectation<input required maxLength={120} value={chantier} onChange={e=>setChantier(e.target.value)}/></label>
    <div className="org-grid"><label>Départ (commune)<input required maxLength={120} value={depart} onChange={e=>setDepart(e.target.value)}/></label><label>Destination (commune)<input required maxLength={120} value={destination} onChange={e=>setDestination(e.target.value)}/></label></div>
    <label>Véhicule<input required maxLength={80} value={vehicule} onChange={e=>setVehicule(e.target.value)}/></label><label>Distance totale réellement parcourue (km)<input type="number" step="0.01" min="0.01" max="5000" required value={km} onChange={e=>setKm(e.target.value)}/></label>
    <label>Observation facultative<textarea maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label>
    <p className="small muted">Saisis le total aller-retour si applicable. Pas d’adresse personnelle complète ni de suivi GPS. L’enregistrement est un brouillon ; tu le confirmeras ensuite.</p>
    <div className="org-actions"><button className="btn primary" disabled={busy}>Enregistrer le brouillon</button><button className="btn" type="button" onClick={onClose}>Annuler</button></div>
  </form></section>;
}

function VDCard({v,uid,roles,busy,mutate,onEdit}:{v:VD;uid:string;roles:Attribution[];busy:boolean;mutate:Mutation;onEdit:()=>void}){
  const [correction,setCorrection]=useState(false),[motif,setMotif]=useState(''),[confirme,setConfirme]=useState(false);
  const a=actions(v,uid,roles);
  const exec=async(action:ActionVD)=>{if(action==='modifier')return onEdit();if(action==='corriger')return setCorrection(true);if(action==='payer'&&!window.confirm('Confirmer que le remboursement a déjà été payé ? Aucun paiement n’est effectué ici.'))return;await mutate('asp_org_deplacement',action,{id:v.id,revision:v.revision,confirme});};
  return <article className="org-vd"><div className="org-ligne"><strong>{v.agent_nom} · {date(v.jour)}</strong><span className={'org-statut '+v.statut}>{STATUTS[v.statut]}</span></div>
    <p>{v.chantier} · {v.depart} → {v.destination}{v.retour?' · retour '+date(v.retour):''}</p><p><strong>{v.km.toLocaleString('fr-FR')} km</strong>{v.montant!==null?' · '+EUR(v.montant):''} · {v.vehicule}</p>
    {v.note&&<p className="small">{v.note}</p>}
    {a.includes('soumettre')&&<label className="org-check"><input type="checkbox" checked={confirme} onChange={e=>setConfirme(e.target.checked)}/> Je confirme l’exactitude des informations et des kilomètres déclarés.</label>}
    <div className="org-actions">{a.map(action=><button key={action} className={'btn '+(['controler','valider','soumettre'].includes(action)?'primary':'')} disabled={busy||(action==='soumettre'&&!confirme)} onClick={()=>void exec(action)}>{BOUTONS[action]}</button>)}</div>
    {correction&&<form onSubmit={async ev=>{ev.preventDefault();if(await mutate('asp_org_deplacement','corriger',{id:v.id,revision:v.revision,commentaire:motif}))setCorrection(false);}}><label>Motif de correction<textarea required maxLength={500} value={motif} onChange={e=>setMotif(e.target.value)}/></label><button className="btn" disabled={busy||!motif.trim()}>Renvoyer à l’agent</button></form>}
    <details><summary>Historique ({v.journal.length})</summary><ol className="org-journal">{v.journal.map((j,i)=><li key={i}><strong>{TITRES[j.action]??j.action}</strong> · {j.acteur} · {new Date(j.instant).toLocaleString('fr-FR')}{j.commentaire&&<p>{j.commentaire}</p>}</li>)}</ol></details>
  </article>;
}

function Gestion({e,d,busy,mutate}:{e:Entreprise;d:Espace;busy:boolean;mutate:Mutation}){
  const agences=d.agences.filter(a=>a.entreprise_id===e.id), equipes=d.equipes.filter(q=>q.entreprise_id===e.id), membres=d.membres.filter(m=>m.entreprise_id===e.id);
  const [agence,setAgence]=useState(agences[0]?.id??''),[equipe,setEquipe]=useState(''),[nouvelleAgence,setNouvelleAgence]=useState(''),[nouvelleEquipe,setNouvelleEquipe]=useState('');
  const [nom,setNom]=useState(''),[email,setEmail]=useState(''),[role,setRole]=useState<RoleOrg>('agent'),[taux,setTaux]=useState(e.taux===null?'':String(e.taux));
  const agir=(action:string,p:Record<string,unknown>)=>mutate('asp_org_gerer',action,{entreprise_id:e.id,...p});
  const a=agences.find(x=>x.id===agence)??agences[0];
  const q=equipes.filter(x=>x.agence_id===a?.id);
  const qId=q.find(x=>x.id===equipe)?.id??q[0]?.id??'';
  return <div className="org-management">
    <section className="org-card"><h2>Structure de l’entreprise</h2><p>Les rôles ne sont pas les habilitations ferroviaires. Attribue uniquement le périmètre nécessaire.</p>
      <form onSubmit={async ev=>{ev.preventDefault();if(await agir('agence',{nom:nouvelleAgence}))setNouvelleAgence('');}}><label>Nom de la nouvelle agence<input required maxLength={80} value={nouvelleAgence} onChange={ev=>setNouvelleAgence(ev.target.value)}/></label><button className="btn primary" disabled={busy}>Ajouter une agence</button></form>
      {agences.length>0&&<><label>Agence sélectionnée<select value={a?.id??''} onChange={ev=>{setAgence(ev.target.value);setEquipe('');}}>{agences.map(x=><option key={x.id} value={x.id}>{x.nom}</option>)}</select></label>
        <form onSubmit={async ev=>{ev.preventDefault();if(await agir('equipe',{agence_id:a?.id,nom:nouvelleEquipe}))setNouvelleEquipe('');}}><label>Nom de la nouvelle équipe<input required maxLength={80} value={nouvelleEquipe} onChange={ev=>setNouvelleEquipe(ev.target.value)}/></label><button className="btn" disabled={busy}>Ajouter une équipe</button></form>
        <p>Équipes : {q.map(x=>x.nom).join(', ')||'aucune'}</p></>}
    </section>
    <section className="org-card"><h2>Rôles et périmètres</h2><p>La personne crée et confirme son compte nominatif, puis tu lui attribues un rôle avec son e-mail exact. L’accès aux frais dépend du rôle, pas du code terrain.</p>
      {a&&<form onSubmit={async ev=>{ev.preventDefault();if(await agir('membre',{agence_id:a.id,equipe_id:['agent','chef'].includes(role)?qId:null,nom,email,role})){setNom('');setEmail('');}}}>
        <label>Nom affiché<input required maxLength={80} value={nom} onChange={ev=>setNom(ev.target.value)}/></label><label>E-mail du compte confirmé<input type="email" required value={email} onChange={ev=>setEmail(ev.target.value)}/></label>
        <label>Rôle<select value={role} onChange={ev=>setRole(ev.target.value as RoleOrg)}>{Object.entries(LIBELLES_ROLES).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        {['agent','chef'].includes(role)&&<label>Équipe<select required value={qId} onChange={ev=>setEquipe(ev.target.value)}>{!q.length&&<option value="">Créer une équipe d’abord</option>}{q.map(x=><option key={x.id} value={x.id}>{x.nom}</option>)}</select></label>}
        <button className="btn primary" disabled={busy||(['agent','chef'].includes(role)&&!qId)}>Attribuer le rôle</button>
      </form>}
    </section>
    <section className="org-card org-management-members"><h2>Membres et attributions</h2><p>{membres.filter(m=>m.actif).length} attribution(s) active(s)</p>
      {membres.map(m=><article className="org-vd" key={m.id}><strong>{m.nom} · {LIBELLES_ROLES[m.role]}</strong><p>{m.email} · {agences.find(a=>a.id===m.agence_id)?.nom} {m.equipe_id?' / '+equipes.find(q=>q.id===m.equipe_id)?.nom:''}</p>{m.actif?<button className="btn" disabled={busy} onClick={()=>{if(window.confirm('Retirer cet accès ? Les déclarations sont conservées.'))void agir('revoquer',{id:m.id});}}>Retirer ce rôle</button>:<span className="org-statut">Révoqué</span>}</article>)}
    </section>
    <section className="org-card"><h2>Barème VD de l’entreprise</h2><p>À renseigner selon les règles de remboursement de l’entreprise. Aucun taux officiel n’est présumé. Les déclarations déjà confirmées gardent leur taux.</p>
      <form onSubmit={ev=>{ev.preventDefault();void agir('bareme',{euro_km:Number(taux)});}}><label>Euros par kilomètre<input type="number" step="0.0001" min="0" max="10" required value={taux} onChange={ev=>setTaux(ev.target.value)}/></label><button className="btn primary" disabled={busy}>Enregistrer le barème</button></form>
    </section>
    <section className="org-card"><h2>Historique des droits et paramètres</h2><p className="muted small">Les 200 derniers événements d’administration visibles pour tes entreprises.</p>
      {(d.journal_org??[]).filter(j=>j.entreprise_id===e.id).map((j,i)=><p key={i}>{new Date(j.instant).toLocaleString('fr-FR')} · {j.acteur} · {j.action}</p>)}
    </section>
  </div>;
}
