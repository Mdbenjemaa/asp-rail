import { describe, expect, it } from 'vitest';
import type { Donnees } from './donnees';
import { bilanAppel, choisirPresence, duJour, etatMembre, SANS_MISSION } from './presence';
import type { Equipe, MembreEquipe } from './session';

const d = (niveau: Donnees['niveau'], titre: string): Donnees => ({ v: 1, titre, etat: `État ${titre}`, niveau, ligne: null, details: ['PK 28+700', 'b', 'c', 'd'], geo: [] });

describe('présence envoyée au chef', () => {
  it('sans mission du jour : sur le chantier, sans mission', () => {
    expect(choisirPresence([], 'asp')).toEqual(SANS_MISSION);
  });
  it('la mission la plus avancée passe devant, puis celle de l’activité choisie', () => {
    const p = choisirPresence([{ activite: 'pn', d: d('attente', 'PN 12') }, { activite: 'chaine', d: d('en-place', 'Annonceur A1') }], 'pn');
    expect(p).toMatchObject({ activite: 'chaine', niveau: 'en-place', titre: 'Annonceur A1' });
    expect(p.details).toHaveLength(3);
    expect(choisirPresence([{ activite: 'asp', d: d('attente', 'Chantier') }, { activite: 'pn', d: d('attente', 'PN 12') }], 'pn').activite).toBe('pn');
  });
  it('la mission partagée l’emporte', () => {
    const p = choisirPresence([{ activite: 'chaine', d: d('en-place', 'Annonceur') }], 'asp', { activite: 'lam', d: d('fini', 'LAM') });
    expect(p).toMatchObject({ activite: 'lam', niveau: 'fini' });
  });
  it('une mission compte pour le jour même ou si elle a été touchée depuis moins de 18 h', () => {
    const now = Date.parse('2026-11-30T02:00:00Z');
    expect(duJour({ date: '2026-11-30', updated: 0 }, '2026-11-30', now)).toBe(true);
    expect(duJour({ date: '2026-11-29', updated: now - 3 * 3600_000 }, '2026-11-30', now)).toBe(true);
    expect(duJour({ date: '2026-11-20', updated: now - 5 * 86_400_000 }, '2026-11-30', now)).toBe(false);
  });
});

const membre = (appareil: string, nom: string, niveau: MembreEquipe['niveau'], x: Partial<MembreEquipe> = {}): MembreEquipe => ({
  appareil, nom, tel: '', entreprise: '', activite: null, titre: '', etat: '', niveau, details: [], rejointLe: Date.parse('2026-11-29T21:00:00'), enPosteDepuis: null, maj: 0, ...x,
});

describe('équipe du chef', () => {
  it('état de chaque agent', () => {
    expect(etatMembre(membre('a', 'A', 'en-place', { enPosteDepuis: Date.parse('2026-11-29T22:05:00') }))).toBe('En poste depuis 22:05');
    expect(etatMembre(membre('a', 'A', 'aucune'))).toBe('Sur le chantier depuis 21:00');
    expect(etatMembre(membre('a', 'A', 'attente'))).toBe('Mission ouverte');
  });
  it('appel : présents et manquants', () => {
    const eq: Equipe = {
      membres: [membre('a', 'Agent A', 'en-place'), membre('b', 'Agent B', 'attente'), membre('c', 'Chef', 'aucune')],
      appel: { id: '1', par: 'Chef', lanceLe: 0, finLe: 1, reponses: [{ appareil: 'c', nom: 'Chef', t: 0 }, { appareil: 'a', nom: 'Agent A', t: 1 }] },
      journal: [],
    };
    const b = bilanAppel(eq);
    expect(b.presents.map((x) => x.nom)).toEqual(['Chef', 'Agent A']);
    expect(b.manquants.map((x) => x.nom)).toEqual(['Agent B']);
    expect(bilanAppel({ ...eq, appel: null })).toEqual({ presents: [], manquants: [] });
  });
});
