import { describe, expect, it } from 'vitest';
import { actions, csvCell, csvVD, exportables, type Attribution, type VD } from './modele';
const v:VD={id:'v',entreprise_id:'e',agence_id:'a',equipe_id:'q',agent_id:'u1',agent_nom:'Agent',jour:'2026-12-01',retour:null,chantier:'Chantier',depart:'Paris',destination:'Lyon',vehicule:'Personnel',km:100,note:'',taux:0.45,montant:45,statut:'soumis',revision:2,controle_par:null,valide_par:null,journal:[]};
const r=(role:Attribution['role'],equipe_id:string|null='q',agence_id='a'):Attribution=>({id:role,nom:role,entreprise_id:'e',agence_id,equipe_id,role,actif:true});
describe('Circuit VD',()=>{
  it('un agent ne peut pas se contrôler même si chef',()=>expect(actions(v,'u1',[r('agent'),r('chef')])).toEqual([]));
  it('seul le chef de la bonne équipe a accès aux actions de contrôle',()=>{
    expect(actions(v,'u2',[r('chef')])).toEqual(['controler','corriger']);
    expect(actions(v,'u2',[r('chef','q2')])).toEqual([]);
  });
  it('le chef ne peut ensuite valider son propre contrôle',()=>{
    const c={...v,statut:'controle' as const,controle_par:'u2'};
    expect(actions(c,'u2',[r('exploitation',null)])).toEqual([]);
    expect(actions(c,'u3',[r('exploitation',null)])).toEqual(['valider','corriger']);
  });
  it('paie voit uniquement les dossiers approuvés dans son agence',()=>{
    const c={...v,statut:'valide' as const,controle_par:'u2',valide_par:'u3'};
    expect(exportables([v,c],[r('paie',null)])).toEqual([c]);
    expect(exportables([c],[r('paie',null,'autre')])).toEqual([]);
    expect(actions(c,'u4',[r('paie',null)])).toEqual(['transmettre']);
  });
  it('CSV neutralise une formule et échappe les guillemets',()=>{
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell(12.5)).toBe('"12,5"');
    expect(csvVD([{...v,agent_nom:'+FORMULE'}])).toContain('"\'+FORMULE"');
  });
});
