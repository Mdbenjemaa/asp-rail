import { useEffect, useState, type FormEvent } from 'react';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { SB_KEY, SB_URL } from '../lib/server';
import { actions, csvVD, exportables, LIBELLES_ROLES, STATUTS, type ActionVD, type Attribution, type Entreprise, type Espace, type RoleOrg, type VD } from './modele';
import './organisation.css';

let client: SupabaseClient | null = null;
const sb = () => client ??= createClient(SB_URL, SB_KEY, { auth: { storageKey: 'asp-organisation-auth', persistSession: false, detectSessionInUrl: true, flowType: 'implicit' } });
const EUR = (v: number) => v.toLocaleString('fr-FR',{style:'currency',currency:'EUR'});
const JOUR = () => new Date().toLocaleDateString('sv', {timeZone:'Europe/Paris'});
const MOIS = () => JOUR().slice(0,7);
const texte = (e: unknown) => e && typeof e==='object' && 'message' in e ? String(e.message) : 'Le serveur ne répond pas. Réessaie avec du réseau.';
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
  const quitter=async()=>{setSession(null);try{await sb().auth.signOut({scope:'local'});}finally{client=null;onExit();}};
  if(initial) return <main className="gate"><p role="status">Connexion…</p></main>;
  if(!session || recovery) return <Connexion recovery={recovery} onRecoveryDone={()=>setRecovery(false)} onExit={()=>void quitter()} message={erreur}/>;
  return <EspaceConnecte key={session.user.id} uid={session.user.id} email={session.user.email??''} onExit={()=>void quitter()} onLogout={()=>{setSession(null);void sb().auth.signOut({scope:'local'});}}/>;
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
  return <main className="gate admin"><div className="gate-card org-login">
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
  const [msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[tab,setTab]=useState<'vd'|'org'>('vd');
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
  const mutate:Mutation=async(rpc,action,p)=>{
    if(busy)return false;
    setBusy(true);setMsg('');
    try{
      const {error}=await sb().rpc(rpc,{action,p});if(error)throw error;
      setMsg(TITRES[action]??'Modification enregistrée.');setVersion(v=>v+1);return true;
    }catch(e){setMsg(texte(e));if(e&&typeof e==='object'&&'code' in e&&['42501','40001'].includes(String(e.code)))setVersion(v=>v+1);return false;}finally{setBusy(false);}
  };
  return <div className="org">
    <header className="org-head"><img src={`${import.meta.env.BASE_URL}icon-192.png`} width={42} height={42} alt=""/><div><h1>Mon espace professionnel</h1><small>{email}</small></div><button className="link-btn" onClick={onLogout}>Déconnexion</button></header>
    <main>
      <button className="link-btn" onClick={onExit}>← Retour au terrain</button>
      {msg&&<p className="org-msg" role="status">{msg}</p>}
      <div className="org-actions"><button className="btn" disabled={chargement||busy} onClick={()=>setVersion(v=>v+1)}>Actualiser</button></div>
      {chargement&&<p role="status">Chargement sécurisé…</p>}
      {!chargement&&!d&&<p>Impossible de charger l’espace. Vérifie la connexion et réessaie.</p>}
      {d&&!e&&<section className="org-card"><h2>En attente d’affectation</h2><p>Ton compte est connecté. L’administrateur de ton entreprise doit l’associer à une agence, une équipe et un rôle.</p></section>}
      {d&&e&&<>
        <label>Entreprise<select value={e.id} onChange={ev=>{setEntreprise(ev.target.value);setTab('vd');}}>{d.entreprises.map(x=><option key={x.id} value={x.id}>{x.nom}</option>)}</select></label>
        <div className="org-roles" aria-label="Mes rôles">{e.admin&&<span>Administration entreprise</span>}{roles.map(r=><span key={r.id}>{LIBELLES_ROLES[r.role]} · {d.agences.find(a=>a.id===r.agence_id)?.nom}{r.equipe_id?' / '+(d.equipes.find(q=>q.id===r.equipe_id)?.nom??''):''}</span>)}</div>
        <nav className="org-tabs" aria-label="Espace professionnel"><button className={tab==='vd'?'on':''} onClick={()=>setTab('vd')}>Voyages de détente</button>{e.admin&&<button className={tab==='org'?'on':''} onClick={()=>setTab('org')}>Organisation</button>}</nav>
        {tab==='org'&&e.admin?<Gestion key={e.id} e={e} d={d} busy={busy} mutate={mutate}/>:<VDPage key={e.id} e={e} d={d} uid={uid} roles={roles} vds={vds} mois={mois} setMois={setMois} mutate={mutate} busy={busy}/>}
      </>}
      <p className="muted small">Les validations sont administratives. Elles ne remplacent ni les règles de sécurité ferroviaire ni les documents de référence.</p>
    </main>
  </div>;
}

function VDPage({e,d,uid,roles,vds,mois,setMois,mutate,busy}:{e:Entreprise;d:Espace;uid:string;roles:Attribution[];vds:VD[];mois:string;setMois:(m:string)=>void;mutate:Mutation;busy:boolean}){
  const [edition,setEdition]=useState<VD|'nouveau'|null>(null),[filtre,setFiltre]=useState<'tous'|'moi'|'a_traiter'>('tous');
  const agents=roles.filter(r=>r.role==='agent');
  const paie=exportables(vds,roles);
  const aTransmettre=paie.filter(v=>v.statut==='valide');
  const visibles=vds.filter(v=>filtre==='tous'||(filtre==='moi'?v.agent_id===uid:actions(v,uid,roles).some(a=>!['modifier','soumettre'].includes(a))));
  const actionsN=vds.filter(v=>actions(v,uid,roles).some(a=>!['modifier','soumettre'].includes(a))).length;
  const moi=vds.filter(v=>v.agent_id===uid);
  const enAttente=moi.filter(v=>['soumis','controle','valide','transmis'].includes(v.statut)).length;
  function exportCSV(selection:VD[],suffix:string){
    const url=URL.createObjectURL(new Blob([csvVD(selection)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`VD-${mois}-${suffix}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <>
    <section className="org-card">
      <h2>Voyages de détente</h2><p>Déclaration → contrôle du chef → validation exploitation → paie.</p>
      {roles.some(r=>r.role==='agent')&&<p className="org-msg">{e.taux===null?'Aucun barème configuré : brouillons possibles, envoi bloqué.':`Barème actuel : ${e.taux.toLocaleString('fr-FR')} €/km. Le montant est figé à la confirmation.`}</p>}
      <label>Mois<input type="month" value={mois} onChange={ev=>{if(ev.target.value){setEdition(null);setMois(ev.target.value);}}}/></label>
      <div className="org-stats"><div><strong>{actionsN}</strong>À traiter</div><div><strong>{enAttente}</strong>Mes VD en cours</div><div><strong>{vds.length}</strong>Visibles ce mois</div></div>
      {agents.length>0&&<button className="btn primary wide" onClick={()=>setEdition('nouveau')}>+ Déclarer un VD</button>}
      {roles.some(r=>r.role==='paie')&&<div className="org-card org-sous"><strong>{EUR(paie.reduce((n,v)=>n+(v.montant??0),0))}</strong><p>{paie.length} déclarations validées, transmises ou payées</p><p>{aTransmettre.length} à transmettre. Les dossiers déjà transmis ou payés sont exclus du fichier à traiter.</p><button className="btn primary wide" disabled={!aTransmettre.length} onClick={()=>exportCSV(aTransmettre,'a-transmettre')}>Exporter les VD à transmettre</button><button className="btn wide" disabled={!paie.length} onClick={()=>exportCSV(paie,'historique')}>Exporter le relevé mensuel (historique)</button></div>}
      {!roles.some(r=>['agent','chef','exploitation','paie'].includes(r.role))&&<p>Le rôle actuel ne donne pas accès aux déclarations individuelles.</p>}
    </section>
    {edition&&<FormVD key={edition==='nouveau'?'new':edition.id} vd={edition==='nouveau'?null:edition} agents={agents} d={d} mois={mois} busy={busy} mutate={mutate} onClose={()=>setEdition(null)}/>}
    <section className="org-card">
      <h2>Déclarations du mois</h2>
      <label>Afficher<select value={filtre} onChange={ev=>setFiltre(ev.target.value as typeof filtre)}><option value="tous">Toutes celles que je peux voir</option><option value="moi">Mes déclarations</option><option value="a_traiter">À traiter par moi</option></select></label>
      {visibles.length===0&&<p className="muted">Aucune déclaration accessible pour ce filtre.</p>}
      {visibles.map(v=><VDCard key={v.id} v={v} uid={uid} roles={roles} busy={busy} mutate={mutate} onEdit={()=>setEdition(v)}/>)}
    </section>
  </>;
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
  return <article className="org-vd"><div className="org-ligne"><strong>{v.agent_nom} · {date(v.jour)}</strong><span className="org-statut">{STATUTS[v.statut]}</span></div>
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
  return <>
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
      {membres.map(m=><article className="org-vd" key={m.id}><strong>{m.nom} · {LIBELLES_ROLES[m.role]}</strong><p>{m.email} · {agences.find(a=>a.id===m.agence_id)?.nom} {m.equipe_id?' / '+equipes.find(q=>q.id===m.equipe_id)?.nom:''}</p>{m.actif?<button className="btn" disabled={busy} onClick={()=>{if(window.confirm('Retirer cet accès ? Les déclarations sont conservées.'))void agir('revoquer',{id:m.id});}}>Retirer ce rôle</button>:<span className="org-statut">Révoqué</span>}</article>)}
    </section>
    <section className="org-card"><h2>Barème VD de l’entreprise</h2><p>À renseigner selon les règles de remboursement de l’entreprise. Aucun taux officiel n’est présumé. Les déclarations déjà confirmées gardent leur taux.</p>
      <form onSubmit={ev=>{ev.preventDefault();void agir('bareme',{euro_km:Number(taux)});}}><label>Euros par kilomètre<input type="number" step="0.0001" min="0" max="10" required value={taux} onChange={ev=>setTaux(ev.target.value)}/></label><button className="btn primary" disabled={busy}>Enregistrer le barème</button></form>
    </section>
    <section className="org-card"><h2>Historique des droits et paramètres</h2><p className="muted small">Les 200 derniers événements d’administration visibles pour tes entreprises.</p>
      {(d.journal_org??[]).filter(j=>j.entreprise_id===e.id).map((j,i)=><p key={i}>{new Date(j.instant).toLocaleString('fr-FR')} · {j.acteur} · {j.action}</p>)}
    </section>
  </>;
}
