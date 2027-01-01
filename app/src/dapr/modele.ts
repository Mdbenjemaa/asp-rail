import type { Attribution } from '../organisation/modele';
export type EtatDapr='a_faire'|'en_cours'|'transmis'|'anomalie'|'a_corriger'|'controle'|'cloture'|'annule';
export const ETATS_DAPR:Record<EtatDapr,string>={a_faire:'À faire',en_cours:'En cours',transmis:'À contrôler',anomalie:'Anomalie signalée',a_corriger:'À corriger',controle:'À clôturer',cloture:'Clôture administrative',annule:'Annulée'};
export interface AgentDapr {id:string;nom:string;user_id:string;agence_id:string;equipe_id:string;planning:string|null}
export interface Boitier {id:string;agence_id:string;numero:string;type:string;etat:'reserve'|'affecte'|'anomalie';materiel_id?:string|null;etat_registre?:'stock'|'attribue'|'anomalie'|'rendu'|'archive'|null}
export const ETATS_REGISTRE_DAPR={stock:'En stock',attribue:'Confié à un agent',anomalie:'Anomalie · bloqué',rendu:'Rendu au propriétaire',archive:'Archivé'} as const;
export function registreBoitier(b:Boitier){return b.etat_registre?ETATS_REGISTRE_DAPR[b.etat_registre]:'Registre non lié'}
export function horsParcBoitier(b:Boitier){return b.etat_registre==='rendu'||b.etat_registre==='archive'}
export function libelleBoitier(b:Boitier){return b.numero+' · '+b.type+' · '+registreBoitier(b)+(b.etat==='anomalie'&&b.etat_registre!=='anomalie'?' · Anomalie DAPR':'')}
export interface RapportDapr {id:string;pk_constate:string;latitude:number|null;longitude:number|null;precision_m:number|null;gps_le:string|null;photo:string;anomalie:boolean;note:string;cree_le:string}
export interface MissionDapr {id:string;entreprise_id:string;agence_id:string;equipe_id:string;agent_id:string;agent_nom:string;boitier_id:string;numero:string;type_boitier:string;jour:string;chantier:string;ligne:string;voie:string;groupe_dispatch:string;pk_depart:string;pk_cible:string;mouvement:string;consigne:string;statut:EtatDapr;revision:number;controle_par:string|null;cloture_par:string|null;rapports:RapportDapr[];journal:{action:string;note:string;revision:number;instant:string}[]}
export interface DataDapr {entreprise_id:string;actif:boolean;autorise:boolean;local_actif:boolean;admin:boolean;plateforme:boolean;telephone_verifie:boolean;agents:AgentDapr[];boitiers:Boitier[];missions:MissionDapr[]}
export function droitDapr(v:MissionDapr,roles:Attribution[],role:Attribution['role']){return roles.some(r=>r.actif&&r.role===role&&r.entreprise_id===v.entreprise_id&&r.agence_id===v.agence_id&&(!r.equipe_id||r.equipe_id===v.equipe_id))}
export function actionsDapr(v:MissionDapr,roles:Attribution[],uid:string,tel:boolean){
 const agent=v.agent_id===uid&&tel&&droitDapr(v,roles,'agent'),chef=v.agent_id!==uid&&droitDapr(v,roles,'chef'),exploit=v.agent_id!==uid&&droitDapr(v,roles,'exploitation');
 return {demarrer:agent&&v.statut==='a_faire',rapport:agent&&['a_faire','en_cours','a_corriger'].includes(v.statut),controler:chef&&['transmis','anomalie'].includes(v.statut),cloturer:exploit&&v.statut==='controle'&&!!v.controle_par&&v.controle_par!==uid,corriger:(chef&&['transmis','anomalie'].includes(v.statut))||(exploit&&v.statut==='controle'&&v.controle_par!==uid),annuler:exploit&&v.statut==='a_faire'};
}
export const filtreAgents=(agents:AgentDapr[],site:string,equipe:string)=>agents.filter(a=>(!site||a.planning===site)&&(!equipe||a.equipe_id===equipe));
export const phoneE164=(v:string)=>{let n=v.replace(/[\s.()-]/g,'');if(/^0[67]\d{8}$/.test(n))n='+33'+n.slice(1);return /^\+[1-9]\d{7,14}$/.test(n)?n:null};
