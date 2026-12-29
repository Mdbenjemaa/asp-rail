import {describe,it,expect} from 'vitest';
import {actionsDapr,filtreAgents,phoneE164,type MissionDapr} from './modele';
import type {Attribution} from '../organisation/modele';
const v={id:'m',entreprise_id:'e',agence_id:'a',equipe_id:'q',agent_id:'u',statut:'a_faire',controle_par:null} as MissionDapr;
const role=(r:Attribution['role'],e='e',q:string|null='q'):Attribution=>({id:r,entreprise_id:e,agence_id:'a',equipe_id:q,nom:r,role:r,actif:true});
describe('DAPR extension',()=>{
 it('bloque l’agent non vérifié et les autres équipes',()=>{
  expect(actionsDapr(v,[role('agent')],'u',false).rapport).toBe(false);
  expect(actionsDapr(v,[role('agent')],'u',true).demarrer).toBe(true);
  expect(actionsDapr(v,[role('agent','e','autre')],'u',true).rapport).toBe(false);
  expect(actionsDapr(v,[role('agent')],'autre',true).rapport).toBe(false);
 });
 it('contrôle et clôture administratifs distincts et cloisonnés',()=>{
  const soumis={...v,statut:'transmis'} as MissionDapr;
  expect(actionsDapr(soumis,[role('chef')],'chef',true).controler).toBe(true);
  expect(actionsDapr(soumis,[role('chef')],'u',true).controler).toBe(false);
  expect(actionsDapr(soumis,[role('chef','autre')],'chef',true).controler).toBe(false);
  const c={...v,statut:'controle',controle_par:'chef'} as MissionDapr;
  expect(actionsDapr(c,[role('exploitation','e',null)],'chef',true).cloturer).toBe(false);
  expect(actionsDapr(c,[role('exploitation','e',null)],'exploit',true).cloturer).toBe(true);
 });
 it('filtre les agents par chantier et groupe et normalise le mobile français',()=>{
  const agents=[{id:'1',nom:'A',user_id:'u1',agence_id:'a',equipe_id:'q',planning:'Nord'},{id:'2',nom:'B',user_id:'u2',agence_id:'a',equipe_id:'r',planning:'Sud'}];
  expect(filtreAgents(agents,'Nord','q').map(a=>a.id)).toEqual(['1']);
  expect(filtreAgents(agents,'Nord','r')).toEqual([]);
  expect(phoneE164('06 00 00 00 00')).toBe('+33600000000');
  expect(phoneE164('invalid')).toBeNull();
 });
});
