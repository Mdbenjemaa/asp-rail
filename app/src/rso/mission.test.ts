import { describe, expect, it } from 'vitest';
import { activitesDuPoste } from '../planning/jour';
import { ALEAS_RSO } from './aleas';
import { MEMO_RSO, REGLES_RSO } from './memo';
import {
  arfsEnCours,
  casPhase,
  delivrerArf,
  ecarts,
  journalTexteRso,
  limitesArf,
  limiteVide,
  manquantes,
  nouvelleMesure,
  nouvelleMissionRso,
  nouvellePhase,
  peutRendre,
  pretPour,
  prochaine,
  recevoirAttestation,
  rendreAttestation,
  restituerArf,
  titreMissionRso,
  type MissionRso,
  type Rce,
} from './mission';
import { EXERCICES_RSO } from './ordre';
import { QUESTIONS_RSO } from './quiz';

const rce: Rce = { id: 'r1', nom: 'Dupont', entreprise: 'TP Rail', catenaire: false };
const cat: Rce = { id: 'r2', nom: 'Martin', entreprise: 'Caténaires SA', catenaire: true };

/** Exercice 1 du support : nuit du 11 au 12/05, DFV V1 et V2, consignation V1 et V2, ZCh PK 55+100 → 57+900. */
function exercice(): MissionRso {
  const zch = { pkDebut: 55.1, pkFin: 57.9 };
  const phase = nouvellePhase('RVB', [nouvelleMesure('AVIC', zch, '1'), nouvelleMesure('AVIC', zch, '2'), nouvelleMesure('AMHT', zch, '1'), nouvelleMesure('AMHT', zch, '2')]);
  return nouvelleMissionRso({ isf: 'ISF 12', rces: [rce, cat], phases: [phase], lieu: { ligne: null, ligneNom: null, ...zch, lieu: '' } });
}

const recevoirTout = (m: MissionRso, perchage = { pkDebut: 55.15, pkFin: 57.85 }) =>
  m.phases[0].mesures.reduce(
    (acc, x) => recevoirAttestation(acc, x, { voie: x.voie, ...(x.genre === 'AMHT' ? perchage : { pkDebut: x.pkDebut, pkFin: x.pkFin }), de: '', numero: '' }),
    m,
  );

describe('mission RSO', () => {
  it('sait si la phase demande une ARF', () => {
    expect(casPhase(nouvellePhase('A', [nouvelleMesure('AAN')]))).toBe('annonce');
    expect(casPhase(nouvellePhase('B', [nouvelleMesure('AAN'), nouvelleMesure('AVIC')]))).toBe('arf');
    expect(casPhase(nouvellePhase('C', [nouvelleMesure('AMHT')]))).toBe('arf');
    expect(casPhase(nouvellePhase('D'))).toBe('vide');
  });

  it('attend toutes les attestations avant l’ARF', () => {
    const m = exercice();
    const ph = m.phases[0];
    expect(manquantes(m, ph)).toHaveLength(4);
    expect(pretPour(m, ph, rce)).toBe(false);
    const avecAvic = ph.mesures.filter((x) => x.genre === 'AVIC').reduce((acc, x) => recevoirAttestation(acc, x, { voie: x.voie, pkDebut: x.pkDebut, pkFin: x.pkFin, de: 'CCh', numero: '12' }), m);
    // L'entreprise spécialisée caténaire se protège elle-même : seules les AVIC lui sont nécessaires (cas 3).
    expect(pretPour(avecAvic, ph, cat)).toBe(true);
    expect(pretPour(avecAvic, ph, rce)).toBe(false);
    expect(pretPour(recevoirTout(m), ph, rce)).toBe(true);
  });

  it('porte sur l’ARF les PK les plus restrictifs (exercice 1 : perchage 55+150 → 57+850)', () => {
    const m = recevoirTout(exercice());
    const l = limitesArf(m, m.phases[0], rce);
    expect(l.map((x) => x.voie)).toEqual(['1', '2']);
    for (const x of l) {
      expect(x.pkDebut).toBeCloseTo(55.15);
      expect(x.pkFin).toBeCloseTo(57.85);
      expect(x.genres).toEqual(['AVIC', 'AMHT']);
    }
    // Pour l'entreprise spécialisée caténaire, l'ARF ne porte que la mesure ferroviaire, aux limites de l'AVIC.
    const lc = limitesArf(m, m.phases[0], cat);
    expect(lc[0].pkDebut).toBeCloseTo(55.1);
    expect(lc[0].genres).toEqual(['AVIC']);
  });

  it('signale une attestation aux limites plus courtes ou sur une autre voie', () => {
    const x = nouvelleMesure('AMHT', { pkDebut: 55.1, pkFin: 57.9 }, '1');
    expect(ecarts(x, { voie: 'V1', pkDebut: 55.1, pkFin: 57.9 })).toEqual([]);
    expect(ecarts(x, { voie: '1', pkDebut: 55.15, pkFin: 57.85 })[0]).toMatch(/plus courtes/);
    expect(ecarts(x, { voie: '2', pkDebut: 55.1, pkFin: 57.9 })[0]).toMatch(/Voie 2/);
    // PK saisis à l'envers : remis dans l'ordre.
    expect(ecarts(x, { voie: '1', pkDebut: 57.9, pkFin: 55.1 })).toEqual([]);
  });

  it.each(['2', 'V2', ' ', 'voie'])('bloque une voie absente ou discordante (%s), même après relecture', (voie) => {
    const m = recevoirTout({ ...exercice(), debut: 1 });
    const ph = m.phases[0];
    const avec = recevoirAttestation(m, ph.mesures[0], { voie, pkDebut: 55.1, pkFin: 57.9, de: '', numero: '' });
    const relue: MissionRso = JSON.parse(JSON.stringify(avec));
    expect(pretPour(relue, ph, rce)).toBe(false);
    expect(limitesArf(relue, ph, rce)).toEqual([]);
    expect(delivrerArf(relue, ph, rce, '1')).toBe(relue);
    expect(prochaine(relue).titre).toMatch(/Vérifier/);
  });

  it('regroupe les libellés de la même voie et garde les bornes les plus restrictives', () => {
    const m = exercice();
    m.phases[0].mesures[2].voie = ' voie 1 ';
    const avec = recevoirTout(m);
    expect(pretPour(avec, m.phases[0], rce)).toBe(true);
    expect(limitesArf(avec, m.phases[0], rce).map((l) => [l.voie, l.pkDebut])).toEqual([['1', 55.15], ['2', 55.15]]);
  });

  it('bloque les limites sans intersection pour le seul RCE concerné', () => {
    const m = recevoirTout(exercice(), { pkDebut: 58, pkFin: 59 });
    expect(pretPour(m, m.phases[0], rce)).toBe(false);
    expect(pretPour(m, m.phases[0], cat)).toBe(true);
    expect(delivrerArf(m, m.phases[0], rce, '1')).toBe(m);
  });

  it('garde le deuxième destinataire dans le résumé après une première ARF', () => {
    const m = recevoirTout({ ...exercice(), debut: 1 });
    const partiel = delivrerArf(m, m.phases[0], rce, '1');
    expect(prochaine(partiel).titre).toMatch(/Délivrer/);
    expect(prochaine(partiel).aide).toContain(cat.nom);
    expect(prochaine(partiel).aide).not.toContain(rce.nom);
    expect(delivrerArf(partiel, m.phases[0], rce, '2')).toBe(partiel);
  });

  it('repère une limite vide', () => {
    expect(limiteVide({ voie: '1', pkDebut: 56, pkFin: 55.5, genres: ['AVIC'] })).toBe(true);
    expect(limiteVide({ voie: '1', pkDebut: 55, pkFin: 56, genres: ['AVIC'] })).toBe(false);
  });

  it('suit la mission jusqu’à la fin : ARF restituées avant de rendre les attestations', () => {
    let m = exercice();
    expect(prochaine({ ...m, isf: '' }).titre).toMatch(/ISF/);
    expect(prochaine(m).titre).toMatch(/ISF en main/);
    m = { ...m, faits: { isf: 1, briefing: 1, rdv: 1, rce: 1, acteurs: 1 } };
    expect(prochaine(m).titre).toBe('Noter le début de mission');
    m = { ...m, debut: Date.now() };
    expect(prochaine(m).titre).toMatch(/^Obtenir/);
    m = recevoirTout(m);
    expect(prochaine(m).titre).toMatch(/Délivrer l’ARF/);
    m = delivrerArf(m, m.phases[0], rce, '1');
    m = delivrerArf(m, m.phases[0], cat, '2');
    expect(arfsEnCours(m)).toHaveLength(2);
    expect(m.arfs[0].limites[0].pkDebut).toBeCloseTo(55.15);
    expect(prochaine(m).titre).toBe('Pendant les travaux');
    expect(peutRendre(m)).toBe(false);
    m = m.arfs.reduce((acc, a) => restituerArf(acc, a.id), m);
    expect(peutRendre(m)).toBe(true);
    expect(prochaine(m).titre).toMatch(/^Rendre/);
    m = m.attestations.reduce((acc, a) => rendreAttestation(acc, a.id), m);
    expect(prochaine(m).titre).toBe('Personnel raccompagné');
    m = { ...m, faits: { ...m.faits, raccompagner: 1, site: 1, debriefing: 1 } };
    expect(prochaine(m).titre).toBe('Noter la fin de mission');
    const texte = journalTexteRso(m);
    expect(texte).toContain('ARF délivrées');
    expect(texte).toContain('restituée');
    expect(m.journal.filter((e) => e.type === 'arf')).toHaveLength(2);
  });

  it('nomme la mission', () => {
    expect(titreMissionRso(nouvelleMissionRso({ isf: 'ISF 12', lieu: { ligne: '830000', ligneNom: null, pkDebut: null, pkFin: null, lieu: '' } }))).toBe('RSO · ISF 12 · ligne 830 000');
  });

  it('a un contenu de révision complet', () => {
    const ids = (l: { id: string }[]) => new Set(l.map((x) => x.id)).size === l.length;
    expect(ids(QUESTIONS_RSO) && ids(MEMO_RSO) && ids(EXERCICES_RSO) && ids(ALEAS_RSO)).toBe(true);
    expect(QUESTIONS_RSO.length).toBeGreaterThanOrEqual(30);
    for (const q of QUESTIONS_RSO) expect(new Set(q.choix).size).toBe(q.choix.length);
    expect(REGLES_RSO.length).toBeGreaterThan(4);
    expect(MEMO_RSO.some((s) => s.id === 'rso-aleas')).toBe(true);
  });

  it('reconnaît un poste RSO dans le planning', () => {
    expect(activitesDuPoste('RSO')).toEqual(['rso']);
    expect(activitesDuPoste('ASP/RSO')).toEqual(['asp', 'rso']);
  });
});
