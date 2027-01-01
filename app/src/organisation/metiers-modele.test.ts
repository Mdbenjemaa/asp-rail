import {describe,it,expect} from 'vitest';
import {permissions,heuresExportables,minutesTexte,type Dossier} from './metiers-modele';
import type {Attribution} from './modele';
const d:Dossier={id:'x',entreprise_id:'e',agence_id:'a',equipe_id:'q',agent_id:'u1',agent_nom:'A',type:'rapport',titre:'Rapport',chantier:'C',jour:'2026-12-26',donnees:{},statut:'soumis',revision:1,controle_par:null,valide_par:null,archive:null,pieces:[],journal:[]};
const r=(role:Attribution['role'],q:string|null='q'):Attribution=>({id:role,nom:role,role,actif:true,entreprise_id:'e',agence_id:'a',equipe_id:q});
describe('Droits métiers côté interface, doublés par le serveur',()=>{
 it('bloque auto-contrôle et double visa',()=>{expect(permissions(d,'u1',[r('chef')])).toEqual([]);expect(permissions({...d,statut:'controle',controle_par:'u2'},'u2',[r('exploitation',null)])).toEqual([]);});
 it('le chef contrôle seulement son équipe',()=>{expect(permissions(d,'u2',[r('chef')])).toEqual(['controler','corriger']);expect(permissions(d,'u2',[r('chef','q2')])).toEqual([]);});
 it('QSE traite les incidents, pas les rapports',()=>{expect(permissions(d,'u2',[r('qse',null)])).toEqual([]);expect(permissions({...d,type:'incident'},'u2',[r('qse',null)])).toEqual(['prendre_qse']);});
 it('export paie exclut rapport et heures non validées',()=>{const h={...d,type:'heures' as const,statut:'valide'};expect(heuresExportables([d,{...h,statut:'controle'},h],[r('paie',null)])).toEqual([h]);expect(minutesTexte(450)).toBe('7 h 30');});
});
