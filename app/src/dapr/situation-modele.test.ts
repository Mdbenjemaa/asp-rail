import {describe,it,expect} from 'vitest';
import {seriePrescrite,fmtM,pkM,copierSituation,nouvelleSituation,nouveauPlacement,verifierSituation} from './situation-modele';
describe('situation logistique DAPR',()=>{
 it('exige une prescription explicite, sans intervalle par défaut',()=>{
  expect(()=>seriePrescrite('1+000','1+100','25','croissant','')).toThrow();
  expect(()=>seriePrescrite('1+000','1+100','','croissant','TEST')).toThrow();
 });
 it('liste seulement les PK de la série saisie, sans ajouter artificiellement un dernier repère',()=>{
  expect(seriePrescrite('1+000','1+090','30','croissant','TEST')).toEqual(['1+000','1+030','1+060','1+090']);
  expect(seriePrescrite('1+090','1+005','30','decroissant','TEST')).toEqual(['1+090','1+060','1+030']);
  expect(()=>seriePrescrite('1+000','1+100','30','decroissant','TEST')).toThrow();
  expect(()=>seriePrescrite('0+000','1+000','1','croissant','TEST')).toThrow();
 });
 it('préserve les mètres signés',()=>{expect(pkM(fmtM(-123))).toBe(-123);expect(pkM(fmtM(12345))).toBe(12345)});
 it('la reprise de la veille ne transmet pas les anciennes confirmations',()=>{
  const s=nouvelleSituation('a','2026-01-01');s.reference='TEST';s.placements=[{...nouveauPlacement(s.voies[0].id,'1+000'),confirme:true,membre_id:'a',pk_depart:'b'}];s.etat='affecte';
  const c=copierSituation(s,'2026-01-02');expect(c.etat).toBe('brouillon');expect(c.reference).toBe('');expect(c.placements[0].confirme).toBe(false);expect(c.placements[0].membre_id).toBe('');
  expect(verifierSituation(c,true).length).toBeGreaterThan(0);
 });
});
