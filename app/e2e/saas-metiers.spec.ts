import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, openApp, test, shot } from './helpers';
import { type Dossier, type ModuleMetier } from '../src/organisation/metiers-modele';
import type { RoleOrg,Attribution } from '../src/organisation/modele';

type R=RoleOrg|'admin'|'super';
const today=new Date().toLocaleDateString('sv',{timeZone:'Europe/Paris'});
const entreprise='e',agence='a',equipe='q',agent='agent-id';
const b64=(o:object)=>Buffer.from(JSON.stringify(o)).toString('base64url');
function dossier(t:ModuleMetier,id:string,s:string,donnees:Record<string,string|number|null>={}):Dossier {
 return {id,entreprise_id:entreprise,agence_id:agence,equipe_id:equipe,agent_id:agent,agent_nom:'Agent fictif',type:t,titre:t+' fictif',chantier:'Chantier test',jour:today,donnees,statut:s,revision:1,controle_par:s==='controle'||s==='valide'?'chef-id':null,valide_par:s==='valide'?'exploitation-id':null,archive:t==='rapport'?{chemin:'e/r.pdf',nom:'rapport.pdf'}:null,pieces:[],journal:[]};
}
async function fixture(page:Page,role:R,ds:Dossier[],viewport={width:1440,height:900}){
 await page.setViewportSize(viewport);
 const now=Math.floor(Date.now()/1000),uid=role+'-id',email=role+'@test.invalid',isAdmin=role==='admin',isSuper=role==='super';
 const user={id:uid,email,aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()};
 const jwt=`${b64({alg:'HS256',typ:'JWT'})}.${b64({sub:uid,email,aud:'authenticated',role:'authenticated',exp:now+3600})}.sig`;
 const r:Attribution={id:'m-'+role,entreprise_id:entreprise,agence_id:agence,equipe_id:['agent','chef'].includes(role)?equipe:null,nom:role+' fictif',role:role as RoleOrg,actif:true};
 const modes={rapport:true,planning:true,heures:true,incident:true,habilitation:true,materiel:true,vd:true};
 const configs=Object.fromEntries(Object.keys(modes).map(k=>[k,{actif:true,autorise:true}]));
 const calls:string[]=[];
 await page.route('**/auth/v1/token?grant_type=password',r=>r.fulfill({json:{access_token:jwt,token_type:'bearer',expires_in:3600,expires_at:now+3600,refresh_token:'refresh-'+uid,user}}));
 await page.route('**/auth/v1/user**',r=>r.fulfill({json:user}));
 await page.route('**/auth/v1/logout**',r=>r.fulfill({status:204,body:''}));
 await page.route('**/rest/v1/rpc/asp_org_espace',r0=>r0.fulfill({json:{user_id:uid,entreprises:[{id:entreprise,nom:'Entreprise fictive',admin:isAdmin,plateforme:isSuper,taux:.45}],agences:[{id:agence,entreprise_id:entreprise,nom:'Agence'}],equipes:[{id:equipe,entreprise_id:entreprise,agence_id:agence,nom:'Equipe 1'}],roles:isAdmin||isSuper?[]:[r],membres:[],vd:[],journal_org:[]}}));
 await page.route('**/rest/v1/rpc/asp_org_metiers',r0=>r0.fulfill({json:{entreprise_id:entreprise,plateforme:isSuper,modules:modes,module_config:configs,plateforme_entreprises:[],agents:[{id:'m-agent',nom:'Agent fictif',agence_id:agence,equipe_id:equipe,user_id:agent}],codes:[{id:'code-fictif',nom:'Code agent',actif:true,user_id:null,lie:false}],archives_a_rattacher:[],materiel:[],dossiers:ds}}));
 await page.route('**/rest/v1/rpc/asp_org_materiel_terrain',r0=>r0.fulfill({json:{materiels:[],remises:[],anomalies:[],journal:[]}}));
 await page.route('**/rest/v1/rpc/asp_org_metier_action',r0=>{
  const {action,p}=r0.request().postDataJSON();calls.push(action);
  let d=ds.find(x=>x.id===p.id);
  if(action==='creer'){
   const donnees:Record<string,string|number|null>=p.type==='heures'?{debut:p.debut,fin:p.fin,pause_min:p.pause_min,minutes:450,mission:p.mission}:p.type==='incident'?{gravite:p.gravite,description:p.description}:p.type==='habilitation'?{qualification:p.qualification,validite:p.validite,organisme:p.organisme}:p.type==='materiel'?{demande:p.demande,article:p.article}:{debut:p.debut,fin:p.fin,mission:p.mission};
   d={...dossier(p.type,p.id,p.type==='planning'?'planifie':'brouillon',donnees),titre:p.titre};ds.push(d);
  }else if(d){
   expect(p.revision).toBe(d.revision);d.revision++;
   if(action==='soumettre'){expect(p.confirme).toBe(true);d.statut='soumis';}
   if(action==='controler'){d.statut='controle';d.controle_par=uid;}
   if(action==='valider'){d.statut='valide';d.valide_par=uid;}
   if(action==='transmettre')d.statut='transmis';
   if(action==='prendre_qse')d.statut='en_traitement';
   if(action==='traiter_qse')d.statut='traite';
   if(action==='corriger')d.statut='a_corriger';
  }
  return r0.fulfill({json:{id:d?.id,statut:d?.statut,revision:d?.revision}});
 });
 await page.route('**/rest/v1/rpc/asp_org_config_metiers',r0=>{const {action,p}=r0.request().postDataJSON();calls.push(action);if(action==='module'||action==='entitlement'){const k=p.module as ModuleMetier|'vd';modes[k]=p.actif;configs[k]={actif:p.actif,autorise:action==='entitlement'?p.actif:true};}return r0.fulfill({json:{id:'ok'}});});
 await openApp(page,{gate:true,path:'./#gestion'});
 await page.getByLabel('E-mail',{exact:true}).fill(email);await page.getByLabel('Mot de passe',{exact:true}).fill('mot-de-passe-de-test');await page.getByRole('button',{name:'Se connecter'}).click();
 const nav=page.getByRole('navigation',{name:'Espace professionnel'});
 await expect(nav).toBeVisible();
 return {nav,calls,ds};
}
test('SaaS agent : planning préremplit heures réelles et ajoute demande matériel',async({page})=>{
 const d=dossier('planning','p1','planifie',{debut:today+'T07:00:00Z',fin:today+'T15:00:00Z',mission:'rso'});
 const {nav,calls}=await fixture(page,'agent',[d],{width:834,height:1112});
 await nav.getByRole('button',{name:'Planning',exact:true}).click();
 await page.getByRole('button',{name:'Préremplir mes heures'}).click();
 await expect(page.getByRole('heading',{name:'Nouvelle déclaration'})).toBeVisible();
 await page.getByLabel('Pause (minutes)').fill('30');
 await page.getByRole('button',{name:'Enregistrer le brouillon'}).click();
 await expect(page.locator('.metier-dossier .org-statut')).toContainText('Brouillon');
 await page.getByRole('checkbox').check();
 await page.getByRole('button',{name:'Confirmer et envoyer'}).click();
 await expect(page.locator('.metier-dossier .org-statut')).toContainText('Soumis');
 await nav.getByRole('button',{name:'Matériel',exact:true}).click();
 await page.getByRole('button',{name:'+ Créer une déclaration'}).click();
 await page.getByLabel('Titre',{exact:true}).fill('Demande matériel fictive');
 await page.getByLabel('Article / matériel').fill('Lampe');
 await page.getByRole('button',{name:'Enregistrer le brouillon'}).click();
 await expect(page.locator('.metier-dossier .org-statut')).toContainText('Brouillon');
 expect(calls).toEqual(['creer','soumettre','creer']);
});
test('SaaS chef : contrôle des rapports de mission et des heures',async({page})=>{
 const {nav,calls}=await fixture(page,'chef',[dossier('rapport','r1','soumis'),dossier('heures','h1','soumis',{debut:today+'T07:00:00Z',fin:today+'T15:00:00Z',minutes:450,pause_min:30,mission:'rso'})]);
 await expect(nav.getByRole('button',{name:'Habilitations'})).toHaveCount(0);
 await nav.getByRole('button',{name:'Rapports de mission'}).click();
 await expect(page.getByRole('button',{name:'Télécharger le PDF original'})).toBeVisible();
 await shot(page,'metiers-rapport-chef');
 await page.getByRole('button',{name:'Contrôler et transmettre'}).click();
 await expect(page.locator('.metier-dossier .org-statut')).toContainText('Contrôlé');
 await nav.getByRole('button',{name:'Heures et pointage'}).click();
 await page.getByRole('button',{name:'Contrôler et transmettre'}).click();
 await expect(page.locator('.metier-dossier .org-statut')).toContainText('Contrôlé');
 expect(calls).toEqual(['controler','controler']);
});
test('SaaS exploitation : visa de rapports, matériel et planification',async({page})=>{
 const {nav,calls}=await fixture(page,'exploitation',[dossier('rapport','r1','controle'),dossier('materiel','m1','controle',{demande:'attribution',article:'Lampe'})]);
 await nav.getByRole('button',{name:'Rapports de mission'}).click();
 await page.getByRole('button',{name:'Valider',exact:true}).click();
 await expect(page.locator('.metier-dossier .org-statut')).toContainText('Validé');
 await nav.getByRole('button',{name:'Matériel',exact:true}).click();await page.getByRole('button',{name:'Valider',exact:true}).click();
 await nav.getByRole('button',{name:'Planning',exact:true}).click();await page.getByRole('button',{name:'+ Planifier un service'}).click();
 await page.getByLabel('Titre',{exact:true}).fill('Service fictif');await page.getByLabel('Début',{exact:true}).fill(today+'T08:00');await page.getByLabel('Fin',{exact:true}).fill(today+'T16:00');
 await page.getByRole('button',{name:'Enregistrer le planning'}).click();
 await expect(page.locator('.metier-dossier .org-statut')).toContainText('Planifié');
 expect(calls).toEqual(['valider','valider','creer']);
});
test('SaaS QSE : traiter incident et vérifier justificatif sans accès paie',async({page})=>{
 const h=dossier('habilitation','q1','soumis',{qualification:'TES M fictif',validite:'2027-12-26',organisme:'Fictif'});h.pieces=[{id:'p',nom:'attestation-fictive.pdf',mime:'application/pdf',chemin:'e/a.pdf'}];
 const {nav,calls}=await fixture(page,'qse',[dossier('incident','i1','soumis',{gravite:'anomalie',description:'Observation fictive'}),h]);
 await expect(nav.getByRole('button',{name:'Paie et exports'})).toHaveCount(0);await expect(nav.getByRole('button',{name:'Heures et pointage'})).toHaveCount(0);
 await nav.getByRole('button',{name:'QSE et incidents'}).click();await page.getByRole('button',{name:'Prendre en charge'}).click();
 await expect(page.locator('.metier-dossier .org-statut')).toContainText('En traitement QSE');await page.getByRole('button',{name:'Clôturer le traitement QSE'}).click();
 await page.getByLabel('Motif / action réalisée').fill('Action corrective fictive');await page.getByRole('button',{name:'Confirmer l’action'}).click();
 await expect(page.locator('.metier-dossier .org-statut')).toContainText('Traité');
 await nav.getByRole('button',{name:'Habilitations'}).click();await expect(page.getByRole('button',{name:'attestation-fictive.pdf'})).toBeVisible();
 await page.getByRole('button',{name:'Valider',exact:true}).click();await page.getByLabel('Motif / action réalisée').fill('Pièce fictive contrôlée');await page.getByRole('button',{name:'Confirmer l’action'}).click();
 await expect(page.locator('.metier-dossier .org-statut')).toContainText('Validé');
 expect(calls).toEqual(['prendre_qse','traiter_qse','valider']);
});
test('SaaS paie : export des seules heures validées',async({page})=>{
 const {nav,calls}=await fixture(page,'paie',[dossier('heures','h1','valide',{debut:today+'T07:00:00Z',fin:today+'T15:00:00Z',minutes:450,pause_min:30,mission:'rso'})]);
 await nav.getByRole('button',{name:'Heures et pointage'}).click();
 const dl=page.waitForEvent('download');await page.getByRole('button',{name:'Exporter les heures à transmettre'}).click();const f=await dl;
 expect(readFileSync((await f.path())!,'utf8')).toContain('"450"');
 await page.getByRole('button',{name:'Marquer transmis'}).click();
 await expect(page.getByRole('button',{name:'Exporter les heures à transmettre'})).toBeDisabled();expect(calls).toEqual(['transmettre']);
});
test('SaaS admin : rattachement nominatif, modules sans facturation',async({page})=>{
 const {nav,calls}=await fixture(page,'admin',[]);
 await nav.getByRole('button',{name:'Accès aux modules'}).click();
 await expect(page.getByRole('heading',{name:'Rattachement terrain nominatif'})).toBeVisible();
 await page.getByLabel('Code terrain (nom, sans secret)').selectOption('code-fictif');await page.getByLabel('Compte agent nominatif').selectOption('m-agent');
 page.once('dialog',d=>void d.accept());await page.getByRole('button',{name:'Rattacher le code'}).click();
 await expect.poll(()=>calls).toContain('lier');
 await shot(page,'metiers-admin');
});

test('SaaS connexion commune : admin passe de gestion à administration sans nouvelle saisie',async({page})=>{
 await fixture(page,'admin',[]);
 let nouvellesConnexions=0;
 page.on('request',r=>{if(r.url().includes('/auth/v1/token?grant_type=password'))nouvellesConnexions++;});
 await page.route('**/rest/v1/rpc/asp_mon_role',r=>r.fulfill({json:{email:'admin@test.invalid',super:false,entreprises:[{id:'e',nom:'Entreprise fictive'}]}}));
 await page.getByRole('link',{name:'Administration terrain',exact:true}).first().click();
 await expect(page.getByRole('tablist',{name:'Administration'})).toBeVisible();
 expect(nouvellesConnexions).toBe(0);
 await expect(page.getByLabel('Mot de passe',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Espace terrain',exact:true}).click();
 await expect(page.getByLabel('Code d’accès')).toBeVisible();
 expect(await page.evaluate(()=>sessionStorage.getItem('asp-saas-auth'))).toBeNull();
});
test('SaaS connexion commune : compte agent ne devient pas admin terrain',async({page})=>{
 await fixture(page,'agent',[]);
 await page.route('**/rest/v1/rpc/asp_mon_role',r=>r.fulfill({json:{email:'agent@test.invalid',super:false,entreprises:[]}}));
 await page.evaluate(()=>{location.hash='#admin';});
 await expect(page.getByText(/n’administre aucune entreprise/)).toBeVisible();
 await expect(page.getByRole('tablist',{name:'Administration'})).toHaveCount(0);
});

test('SaaS justificatif : dépôt dans le brouillon puis transmission à QSE',async({page})=>{
 const d=dossier('habilitation','q1','brouillon',{qualification:'TES M fictif',validite:'2027-12-26'});
 const {nav}=await fixture(page,'agent',[d],{width:390,height:844});
 const chemin='e/q1/piece-fictive.pdf';let uploaded=false;
 await page.route('**/rest/v1/rpc/asp_org_piece_action',r=>{const {action}=r.request().postDataJSON();if(action==='confirmer'){expect(uploaded).toBe(true);d.pieces.push({id:'piece',nom:'attestation-fictive.pdf',mime:'application/pdf',chemin});}return r.fulfill({json:{id:'piece',chemin,etat:action==='confirmer'?'prete':'reserve'}});});
 await page.route('**/storage/v1/object/asp-org-pieces/**',r=>{uploaded=true;return r.fulfill({json:{Key:'asp-org-pieces/'+chemin,Id:'piece'}});});
 await nav.getByRole('button',{name:'Habilitations'}).click();
 await page.locator('input[type=file]').setInputFiles({name:'attestation-fictive.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nJustificatif fictif de recette')});
 await expect(page.getByRole('button',{name:'attestation-fictive.pdf'})).toBeVisible();
 await page.getByRole('checkbox').check();await page.getByRole('button',{name:'Confirmer et envoyer'}).click();
 await expect(page.locator('.metier-dossier .org-statut')).toContainText('Soumis');
});
test('SaaS plateforme : autoriser les modules sans afficher les dossiers financiers',async({page})=>{
 const {nav,calls}=await fixture(page,'super',[]);
 await expect(nav.getByRole('button',{name:'Paie et exports'})).toHaveCount(0);
 await nav.getByRole('button',{name:'Accès aux modules'}).click();
 const card=page.locator('article.metier-setting').filter({hasText:'Matériel'});
 await card.getByRole('checkbox',{name:'Autorisation plateforme'}).click();
 await expect(card).toContainText('Créations suspendues');await expect(card.getByRole('checkbox',{name:'Autorisation plateforme'})).not.toBeChecked();expect(calls).toContain('entitlement');
 const vd=page.locator('article.metier-setting').filter({hasText:'Voyages de détente'});await vd.getByRole('checkbox',{name:'Autorisation plateforme'}).click();await expect(vd).toContainText('Créations suspendues');
 await expect(page.getByRole('heading',{name:'Rattachement terrain nominatif'})).toHaveCount(0);
});

test('DAPR extension : exploitation affecte des boîtiers dans son espace ASP, puis voit la carte',async({page})=>{
 const {nav}=await fixture(page,'exploitation',[],{width:1280,height:900});
 const missions: Record<string,unknown>[]=[];
 const state={entreprise_id:entreprise,actif:true,autorise:true,local_actif:true,admin:false,plateforme:false,telephone_verifie:false,
 agents:[{id:'m-agent',nom:'Agent fictif',user_id:agent,agence_id:agence,equipe_id:equipe,planning:'Chantier test'}],
 boitiers:[{id:'b1',agence_id:agence,numero:'FICT-001',type:'Boîtier fictif',etat:'reserve'}],missions};
 await page.route('**/rest/v1/rpc/asp_org_dapr',r=>r.fulfill({json:state}));
 await page.route('**/rest/v1/rpc/asp_org_dapr_action',r=>{
  const {action,p}=r.request().postDataJSON();expect(action).toBe('affecter');expect(p.items.length).toBe(1);expect(p.items[0].membre_id).toBe('m-agent');
  missions.push({id:'m1',entreprise_id:entreprise,agence_id:agence,equipe_id:equipe,agent_id:agent,agent_nom:'Agent fictif',boitier_id:'b1',numero:'FICT-001',type_boitier:'Boîtier fictif',jour:today,chantier:p.chantier,ligne:p.ligne,voie:p.voie,groupe_dispatch:p.groupe_dispatch,pk_depart:p.items[0].pk_depart,pk_cible:p.items[0].pk_cible,mouvement:p.items[0].mouvement,consigne:'',statut:'a_faire',revision:1,controle_par:null,cloture_par:null,rapports:[],journal:[]});
  return r.fulfill({json:{nombre:1}});
 });
 await nav.getByRole('button',{name:'DAPR Dispatch'}).click();await page.getByRole('button',{name:'Affecter les mouvements'}).click();
 await page.getByLabel('Chantier du planning').selectOption('Chantier test');
 await page.getByLabel('Chantier / mission').fill('Chantier test');
 await page.getByLabel('Groupe dispatch').fill('Groupe fictif');
 await page.getByLabel('Ligne ferroviaire').fill('830000');
 await page.getByLabel('Agent nominatif').selectOption('m-agent');
 await page.getByLabel('Boîtier',{exact:true}).selectOption('b1');
 await page.getByLabel('PK départ / dépôt').fill('28+500');
 await page.getByLabel('PK cible prescrit').fill('28+718');
 await page.getByRole('button',{name:'Affecter 1 mouvement(s)'}).click();
 await expect(page.getByText('FICT-001 · Boîtier fictif')).toBeVisible();
 await expect(page.getByRole('img',{name:'Tracé ferroviaire et repères déclarés'})).toBeVisible();
 await shot(page,'dapr-extension-exploitation');
});
test('DAPR extension : un agent sans mobile confirmé voit uniquement la demande de vérification',async({page})=>{
 const {nav}=await fixture(page,'agent',[],{width:390,height:844});
 await page.route('**/rest/v1/rpc/asp_org_dapr',r=>r.fulfill({json:{entreprise_id:entreprise,actif:true,autorise:true,local_actif:true,admin:false,plateforme:false,telephone_verifie:false,agents:[],boitiers:[],missions:[]}}));
 await nav.getByRole('button',{name:'DAPR Dispatch'}).click();
 await expect(page.getByRole('heading',{name:'Vérifier mon téléphone'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Affecter les mouvements'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Demander le SMS'})).toBeVisible();
 await shot(page,'dapr-extension-mobile');
});

test('DAPR : navigation et libellés lisibles sur téléphone, tablette et ordinateur',async({page})=>{
 const {nav}=await fixture(page,'exploitation',[],{width:320,height:680});
 await page.route('**/rest/v1/rpc/asp_org_dapr',r=>r.fulfill({json:{entreprise_id:entreprise,actif:true,autorise:true,local_actif:true,admin:false,plateforme:false,telephone_verifie:false,
 agents:[{id:'m-agent',nom:'Agent fictif',user_id:agent,agence_id:agence,equipe_id:equipe,planning:'Chantier test'}],boitiers:[{id:'b1',agence_id:agence,numero:'FICT-001',type:'Boîtier fictif',etat:'reserve'}],missions:[]}}));
 await nav.getByRole('button',{name:'DAPR Dispatch'}).click();
 const dapr=page.locator('.dapr-extension');
 await expect(dapr.getByRole('heading',{name:'DAPR Dispatch'})).toBeVisible();
 const check=async()=>{
  const broken=await dapr.evaluate(el=>{
   const errors:string[]=[];
   if(el.scrollWidth>el.clientWidth+2) errors.push('débordement du module');
   for(const b of el.querySelectorAll<HTMLButtonElement>('button')){
    if(!b.getClientRects().length)continue;
    const rect=b.getBoundingClientRect();
    if(rect.height<43||b.scrollWidth>b.clientWidth+2||rect.right>innerWidth+2)errors.push(b.textContent||'bouton');
    const walker=document.createTreeWalker(b,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
     const n=walker.currentNode;
     for(const word of n.textContent?.matchAll(/\S+/g)??[]){
      const range=document.createRange();range.setStart(n,word.index??0);range.setEnd(n,(word.index??0)+word[0].length);
      if(range.getClientRects().length>1)errors.push('mot coupé : '+word[0]);
     }
    }
   }
   return errors;
  });
  expect(broken).toEqual([]);
 };
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:844});
  await dapr.getByRole('button',{name:'Missions',exact:true}).click();await check();
  await dapr.getByRole('button',{name:'Filtres',exact:true}).click();await expect(dapr.getByLabel('Chantier',{exact:false})).toBeVisible();await check();
  await dapr.getByRole('button',{name:'Filtres',exact:true}).click();
  await dapr.getByRole('button',{name:'Carte',exact:true}).click();await check();
  await dapr.getByRole('button',{name:'Affecter les mouvements'}).click();await check();
  await dapr.getByRole('button',{name:'Ajouter un mouvement'}).click();await check();
  await dapr.getByRole('button',{name:'Parc des boîtiers'}).click();await check();
 }
});

test('DAPR situation : série de brouillon, édition de PK, schéma et enregistrement',async({page})=>{
 const {nav}=await fixture(page,'exploitation',[],{width:1280,height:900});
 const agenceId='a',track='v1';
 const situation={id:'s1',agence_id:agenceId,jour:today,chantier:'Exercice Situation',reference:'Document fictif sans usage terrain',revision:1,etat:'brouillon',
  voies:[{id:track,nom:'V1 bis',ligne:'830000',role:'annoncee',sens:'croissant',debut:'28+700',fin:'28+900',longueur:'200',poa:'28+690',rearmement:''},{id:'v2',nom:'V2',ligne:'830000',role:'travail',sens:'decroissant',debut:'28+700',fin:'28+900',longueur:'',poa:'',rearmement:''}],
  placements:[{id:'p1',voie_id:track,type:'ASL',numero:'REP-TEST',boitier_id:'',pk:'28+718',pk_depart:'',mouvement:'deplacer',membre_id:'',groupe:'',consigne:'',confirme:false}]};
 await page.route('**/rest/v1/rpc/asp_org_dapr',r=>r.fulfill({json:{entreprise_id:entreprise,actif:true,autorise:true,local_actif:true,admin:false,plateforme:false,telephone_verifie:false,agents:[],boitiers:[],missions:[]}}));
 let saved=0;
 await page.route('**/rest/v1/rpc/asp_org_dapr_situation',r=>{
  const {action,p}=r.request().postDataJSON();if(action==='lire')return r.fulfill({json:[situation]});
  expect(action).toBe('sauver');expect(p.situation.placements).toHaveLength(4);expect(p.situation.placements.every((x:{confirme:boolean})=>!x.confirme)).toBe(true);
  saved++;return r.fulfill({json:{...p.situation,revision:2}});
 });
 await nav.getByRole('button',{name:'DAPR Dispatch'}).click();
 const dapr=page.locator('.dapr-extension');
 await dapr.getByRole('button',{name:'Situation',exact:true}).click();
 await dapr.getByRole('button',{name:/Exercice Situation/}).click();
 await dapr.getByRole('button',{name:'Schéma',exact:true}).click();
 await expect(dapr.getByRole('img',{name:'Schéma linéaire multi-voies'})).toBeVisible();
 await dapr.getByRole('button',{name:'Série prescrite'}).click();
 await dapr.getByLabel('Premier PK',{exact:true}).fill('28+740');
 await dapr.getByLabel('PK limite',{exact:true}).fill('28+760');
 await dapr.getByLabel('Intervalle prescrit (m)').fill('10');
 await dapr.getByRole('button',{name:'Dessiner la série'}).click();
 await expect(dapr.getByText('4 repère(s) · 0 PK confirmés')).toBeVisible();
 await expect(dapr.locator('.sit-draggable')).toHaveCount(4);
 const marker=dapr.locator('.sit-draggable rect').first();await marker.scrollIntoViewIfNeeded();
 const r=await marker.boundingBox();expect(r).not.toBeNull();
 if(r){await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();await page.mouse.move(r.x+r.width/2+45,r.y+r.height/2,{steps:5});await page.mouse.up()}
 await expect(dapr.getByLabel('PK prescrit (exact)').first()).not.toHaveValue('28+718');
 await dapr.getByRole('button',{name:'Enregistrer',exact:true}).click();
 await expect(dapr.getByText('Brouillon enregistré.',{exact:true})).toBeVisible();
 expect(saved).toBe(1);
 await dapr.getByRole('button',{name:'Carte MapLibre',exact:true}).click();
 await expect(dapr.locator('.sit-map canvas').or(dapr.getByRole('img',{name:'Carte géographique 2D de secours'})).first()).toBeVisible({timeout:20000});
 await dapr.getByRole('button',{name:'Couches PK Rail'}).click();await expect(dapr.getByRole('checkbox',{name:'Carrés, sémaphores, carrés violets'})).toBeChecked();
 await dapr.getByRole('button',{name:'Schéma',exact:true}).click();
 await page.setViewportSize({width:390,height:844});
 await expect(dapr.getByRole('img',{name:'Schéma linéaire multi-voies'})).toBeVisible();
 expect(await dapr.evaluate(el=>el.scrollWidth<=el.clientWidth+2)).toBe(true);
});

test('Matériel nominatif : réception hors ligne, rejeu et révocation simulés', async ({page,context})=>{
 const {nav}=await fixture(page,'agent',[],{width:390,height:844});
 const x={id:'radio-test',agence_id:agence,code:'RAD-041',nom:'Radio fictive',genre:'Radio',provenance:'propriete',chantier:'Chantier test',lieu:'Dépôt',etat:'stock',detenteur:null as string|null,revision:1,controle:null,echeance:null,retour_agent:null};
 const r={id:'remise-test',materiel_id:x.id,code:x.code,nom:x.nom,type:'remise',agent_id:agent,statut:'attente',cree_par:'exploitation-id',decision_par:null as string|null,cree_le:new Date().toISOString(),decision_le:null as string|null,chantier:x.chantier,lieu:'Dispatch A',constat:'non_controle',note:'Bon fictif'};
 let forbidden=false;const commands:Record<string,unknown>[]=[];
 await page.route('**/rest/v1/rpc/asp_org_materiel_terrain',route=>forbidden?route.fulfill({status:403,json:{code:'42501',message:'Accès matériel refusé'}}):route.fulfill({json:{materiels:[x],remises:[r],anomalies:[],journal:[]}}));
 await page.route('**/rest/v1/rpc/asp_org_materiel_terrain_action',route=>{
  const {action,p}=route.request().postDataJSON();expect(action).toBe('confirmer');expect(p.id).toBe(x.id);expect(p.acteur_attendu).toBe(agent);expect(p.remise_id).toBe(r.id);expect(p.revision).toBe(1);commands.push(p);
  x.etat='attribue';x.detenteur=agent;x.revision=2;x.lieu='Dispatch A';r.statut='confirmee';r.decision_par=agent;r.decision_le=new Date().toISOString();
  return route.fulfill({json:{id:x.id,revision:x.revision,remise_id:r.id,anomalie_id:null}});
 });
 await nav.getByRole('button',{name:'Matériel',exact:true}).click();
 const panel=page.locator('section.org-card').filter({has:page.getByRole('heading',{name:'Parc matériel nominatif',exact:true})});
 await expect(panel.getByText('RAD-041 · Radio fictive',{exact:true})).toBeVisible();
 await context.setOffline(true);
 await panel.getByRole('button',{name:'Confirmer',exact:true}).click();
 await panel.getByRole('button',{name:'Enregistrer',exact:true}).click();
 await expect(panel.getByText('1 commande(s) non confirmée(s)')).toBeVisible();
 expect(commands).toHaveLength(0);
 const key=await page.evaluate(()=>JSON.parse(localStorage.getItem('asp-materiel-commandes-v1:agent-id:e')||'[]')[0]?.p?.requete_id);
 expect(key).toBeTruthy();
 await context.setOffline(false);
 await expect.poll(()=>commands.length).toBe(1);
 expect(commands[0].requete_id).toBe(key);
 await expect(panel.getByRole('button',{name:'Restituer',exact:true})).toBeVisible();
 await expect(panel.getByText('1 commande(s) non confirmée(s)')).toHaveCount(0);
 forbidden=true;
 await panel.getByRole('button',{name:'Actualiser le parc'}).click();
 await expect(panel.getByText('RAD-041 · Radio fictive',{exact:true})).toHaveCount(0);
 await expect(panel.getByText(/Accès matériel refusé/)).toBeVisible();
});

test('DAPR parc : état du registre partagé et matériels hors parc non sélectionnables',async({page})=>{
 const {nav}=await fixture(page,'exploitation',[],{width:1280,height:900});
 const etat={entreprise_id:entreprise,actif:true,autorise:true,local_actif:true,admin:false,plateforme:false,telephone_verifie:false,
 agents:[{id:'m-agent',nom:'Agent fictif',user_id:agent,agence_id:agence,equipe_id:equipe,planning:'Chantier test'}],
 boitiers:[
  {id:'b1',agence_id:agence,numero:'FICT-001',type:'Boîtier fictif',etat:'anomalie',materiel_id:'mat1',etat_registre:'anomalie'},
  {id:'b2',agence_id:agence,numero:'FICT-002',type:'Boîtier fictif',etat:'reserve',materiel_id:'mat2',etat_registre:'rendu'},
  {id:'b3',agence_id:agence,numero:'FICT-003',type:'Boîtier fictif',etat:'reserve',materiel_id:'mat3',etat_registre:'stock'},
 ],missions:[]};
 await page.route('**/rest/v1/rpc/asp_org_dapr',r=>r.fulfill({json:etat}));
 await nav.getByRole('button',{name:'DAPR Dispatch'}).click();
 const dapr=page.locator('.dapr-extension');
 await dapr.getByRole('button',{name:'Parc des boîtiers'}).click();
 await expect(dapr.locator('.dapr-inventory-row').filter({hasText:'FICT-001'})).toContainText('Anomalie · bloqué');
 await expect(dapr.locator('.dapr-inventory-row').filter({hasText:'FICT-002'})).toContainText('Rendu au propriétaire');
 await dapr.getByRole('button',{name:'Affecter les mouvements'}).click();
 await dapr.getByLabel('Agent nominatif').selectOption('m-agent');
 const boitiers=dapr.getByLabel('Boîtier',{exact:true});
 await expect(boitiers.locator('option[value="b2"]')).toBeDisabled();
 await expect(boitiers.locator('option[value="b1"]')).toBeEnabled();
 await expect(boitiers.locator('option[value="b3"]')).toBeEnabled();
 await expect(boitiers.locator('option[value="b1"]')).toContainText('Anomalie · bloqué');
});
