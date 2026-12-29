import {parsePk} from '../lib/pk';
export type SensDapr='croissant'|'decroissant'|'deux';
export type VoieRole='travail'|'annoncee'|'autre';
export interface VoieDapr {id:string;nom:string;ligne:string;sens:SensDapr;role:VoieRole;debut:string;fin:string;longueur:string;poa:string;rearmement:string}
export interface Placement {id:string;voie_id:string;type:string;numero:string;boitier_id:string;pk:string;pk_depart:string;mouvement:'installer'|'deplacer'|'recuperer'|'retirer';membre_id:string;groupe:string;consigne:string;confirme:boolean}
export interface Situation {id:string;agence_id:string;jour:string;chantier:string;reference:string;voies:VoieDapr[];placements:Placement[];revision:number;etat:'brouillon'|'affecte'}
export const MAT=['ASL','CA','BA','Détecteur annonce','Détecteur réarmement','Réserve','Autre'];
export const pkM=(s:string)=>{const p=parsePk(s);return p===null||!Number.isFinite(p)?null:Math.round(p*1000)};
export const fmtM=(m:number)=>m<0?'-'+Math.floor(-m/1000)+'+'+String(-m%1000).padStart(3,'0'):Math.floor(m/1000)+'+'+String(m%1000).padStart(3,'0');
export const nouvelleVoie=():VoieDapr=>({id:crypto.randomUUID(),nom:'',ligne:'',sens:'croissant',role:'travail',debut:'',fin:'',longueur:'',poa:'',rearmement:''});
export const nouveauPlacement=(voie:string,pk=''):Placement=>({id:crypto.randomUUID(),voie_id:voie,type:'ASL',numero:'',boitier_id:'',pk,pk_depart:'',mouvement:'deplacer',membre_id:'',groupe:'',consigne:'',confirme:false});
export const nouvelleSituation=(agence_id:string,jour:string):Situation=>({id:crypto.randomUUID(),agence_id,jour,chantier:'',reference:'',voies:[nouvelleVoie()],placements:[],revision:0,etat:'brouillon'});
export const copierSituation=(s:Situation,jour:string):Situation=>({...s,id:crypto.randomUUID(),jour,reference:'',revision:0,etat:'brouillon',placements:s.placements.map(p=>({...p,id:crypto.randomUUID(),confirme:false,membre_id:'',pk_depart:''}))});
/** Saisie assistée d'une liste de PK à partir d'une prescription fournie. Jamais un calcul de couverture. */
export function seriePrescrite(premier:string,dernier:string,intervalle:string,sens:'croissant'|'decroissant',reference:string):string[]{
 const a=pkM(premier),b=pkM(dernier),step=Number(intervalle);
 if(!reference.trim())throw Error('Indique la référence de la prescription d’espacement.');
 if(a===null||b===null||!/^\d+$/.test(intervalle)||!Number.isSafeInteger(step)||step<1)throw Error('Saisis les deux PK et un intervalle entier prescrit en mètres.');
 const sign=sens==='croissant'?1:-1;
 if((b-a)*sign<0)throw Error('Le sens choisi ne correspond pas à la plage saisie.');
 const count=Math.floor(Math.abs(b-a)/step)+1;
 if(count>200)throw Error('Maximum 200 repères par situation. Réduis le lot de saisie.');
 return Array.from({length:count},(_,i)=>fmtM(a+sign*i*step));
}
export function verifierSituation(s:Situation,affecter=false):string[] {
 const errors:string[]=[];
 if(!s.chantier.trim())errors.push('Nom du chantier requis.');
 if(!s.voies.length||s.voies.length>12)errors.push('Renseigne de 1 à 12 voies.');
 if(s.placements.length>200)errors.push('Maximum 200 repères.');
 const seen=new Set<string>();
 for(const v of s.voies){
  if(!v.nom.trim()||!/^\d{6}$/.test(v.ligne))errors.push('Nom et numéro de ligne de chaque voie requis.');
  const key=v.ligne+'|'+v.nom.trim().toUpperCase();
  if(seen.has(key))errors.push('Voie en double : '+v.nom);seen.add(key);
  if(v.role!=='autre'&&(pkM(v.debut)===null||pkM(v.fin)===null))errors.push('PK de début et fin requis : '+v.nom);
  if(v.role==='annoncee'&&(!v.longueur.trim()||!Number.isFinite(Number(v.longueur))||Number(v.longueur)<=0||pkM(v.poa)===null))errors.push('Longueur déclarée et POA requis : '+v.nom);
  if(v.rearmement&&pkM(v.rearmement)===null)errors.push('PK de réarmement invalide : '+v.nom);
 }
 const boxes=new Set<string>();
 for(const p of s.placements){
  if(!s.voies.some(v=>v.id===p.voie_id)||pkM(p.pk)===null||!p.type.trim())errors.push('Repère sans voie, type ou PK valide.');
  if(p.boitier_id){if(boxes.has(p.boitier_id))errors.push('Un matériel du parc ne peut figurer deux fois.');boxes.add(p.boitier_id)}
  if(affecter&&(!p.confirme||!p.boitier_id||!p.membre_id||!p.pk_depart.trim()))errors.push('Confirme le PK, choisis le boîtier du parc, l’agent et le départ de chaque mouvement.');
 }
 if(affecter&&(!s.reference.trim()||!s.placements.length))errors.push('Référence de prescription et au moins un mouvement requis.');
 return [...new Set(errors)];
}
