import type { Attribution,RoleOrg } from './modele';
export type ModuleMetier='rapport'|'planning'|'heures'|'incident'|'habilitation'|'materiel';
export type ModuleOption = ModuleMetier | 'vd';
export const MODULES:Record<ModuleMetier,{nom:string;icon:string;roles:RoleOrg[]}> = {
  planning:{nom:'Planning',icon:'calendar',roles:['agent','chef','exploitation']},
  rapport:{nom:'Rapports de mission',icon:'file',roles:['agent','chef','exploitation']},
  heures:{nom:'Heures et pointage',icon:'clock',roles:['agent','chef','exploitation','paie']},
  incident:{nom:'QSE et incidents',icon:'alert',roles:['agent','chef','exploitation','qse']},
  habilitation:{nom:'Habilitations',icon:'check',roles:['agent','qse']},
  materiel:{nom:'Matériel',icon:'tool',roles:['agent','chef','exploitation']},
};
export const ETATS:Record<string,string>={brouillon:'Brouillon',soumis:'Soumis',a_corriger:'À corriger',controle:'Contrôlé',valide:'Validé',transmis:'Transmis à la paie',planifie:'Planifié',annule:'Annulé',en_traitement:'En traitement QSE',traite:'Traité'};
export type EtatMetier=keyof typeof ETATS;
export type ActionMetier='modifier'|'soumettre'|'controler'|'valider'|'corriger'|'prendre_qse'|'traiter_qse'|'transmettre'|'annuler_planning';
export interface Piece { id:string;nom:string;mime:string;chemin:string }
export interface Dossier {
 id:string;entreprise_id:string;agence_id:string;equipe_id:string;agent_id:string;agent_nom:string;type:ModuleMetier;titre:string;chantier:string;jour:string;
 donnees:Record<string,string|number|null>;statut:EtatMetier;revision:number;controle_par:string|null;valide_par:string|null;
 archive:{nom:string;chemin:string}|null;pieces:Piece[];journal:{action:string;acteur:string;commentaire:string;instant:string}[];
}
export interface AgentMetier {id:string;nom:string;agence_id:string;equipe_id:string;user_id:string}
export interface MetiersData {
 entreprise_id:string;plateforme:boolean;modules:Record<ModuleOption,boolean>;
 module_config:Record<ModuleOption,{actif:boolean;autorise:boolean}>;
 plateforme_entreprises:{id:string;nom:string;modules:Record<ModuleOption,boolean>}[];
 agents:AgentMetier[];codes:{id:string;nom:string;actif:boolean;user_id:string|null;lie:boolean}[];
 archives_a_rattacher:{id:string;titre:string;nom:string;type:string;date:string;code_id:string|null}[];
 materiel:{id:string;nom:string;genre:string;numero:string;echeance:string|null;remis_le:string;rendu_le:string|null;agent:string}[];
 dossiers:Dossier[];
}
export function aRole(d:Dossier,roles:Attribution[],role:RoleOrg):boolean {
 return roles.some(r=>r.actif&&r.role===role&&r.entreprise_id===d.entreprise_id&&r.agence_id===d.agence_id&&(!r.equipe_id||r.equipe_id===d.equipe_id));
}
export function permissions(d:Dossier,uid:string,roles:Attribution[]):ActionMetier[]{
 const r=(role:RoleOrg)=>aRole(d,roles,role), t=d.type,s=d.statut;
 if(t==='planning')return s==='planifie'&&r('exploitation')?['modifier','annuler_planning']:[];
 if(d.agent_id===uid) {
   return ['brouillon','a_corriger'].includes(s)&&r('agent')?(t==='rapport'?['soumettre']:['modifier','soumettre']):[];
 }
 if(['rapport','heures','materiel'].includes(t)){
   if(s==='soumis'&&r('chef'))return ['controler','corriger'];
   if(s==='controle'&&d.controle_par!==uid&&r('exploitation'))return ['valider','corriger'];
 }
 if(t==='habilitation'&&s==='soumis'&&r('qse'))return ['valider','corriger'];
 if(t==='incident'&&r('qse')){if(s==='soumis')return ['prendre_qse'];if(s==='en_traitement')return ['traiter_qse'];}
 if(t==='heures'&&s==='valide'&&r('paie')&&d.controle_par!==uid&&d.valide_par!==uid)return ['transmettre'];
 return [];
}
export function minutesTexte(n:number){return `${Math.floor(n/60)} h ${String(n%60).padStart(2,'0')}`;}
export function heuresExportables(ds:Dossier[],roles:Attribution[]){return ds.filter(d=>d.type==='heures'&&d.statut==='valide'&&aRole(d,roles,'paie'));}
