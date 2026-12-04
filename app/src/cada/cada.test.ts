import { describe, expect, it } from 'vitest';
import type { Resultat, ResultatVoie } from '../asp/rules';
import { demoRpc, remettreDemo } from '../demo/serveur';
import { colonnesCada, dateCourte, erreurColonne, ligneDeA } from './cada';
import { nomFicheCada } from './pdf';

const voie = (voie: string, sens: 'croissant' | 'decroissant', vitesse: number, da: number, distance: number): ResultatVoie => ({
  voieId: voie,
  voie,
  sens,
  vitesse,
  da,
  distance,
  limiteAmont: null,
  pointAnnonce: null,
});
const resultat = (voies: ResultatVoie[], dd = 5, ms = 5): Resultat => ({
  situation: 'circulee',
  dfv: [],
  exemption: null,
  dd: { saisi: dd, retenu: dd, erreurs: [], conseils: [] },
  ms: { valeur: ms, raisons: [] },
  da: dd + ms,
  voies,
  alertes: [],
});

describe('fiche CADA', () => {
  it('ligne : de … à …, d’après le nom de la ligne', () => {
    expect(ligneDeA('Ligne de Paris-Lyon à Marseille-St-Charles')).toEqual({ de: 'Paris-Lyon', a: 'Marseille-St-Charles' });
    expect(ligneDeA('Ligne de Longeray-Léaz au Bouveret')).toEqual({ de: 'Longeray-Léaz', a: 'Bouveret' });
    expect(ligneDeA('Raccordement de Bezons')).toEqual({ de: 'Bezons', a: '' });
    expect(ligneDeA(null)).toEqual({ de: '', a: '' });
  });

  it('colonnes d’après le calcul du chantier : voies regroupées par côté-sens et vitesse, côté proposé', () => {
    const r = resultat([voie('V2B', 'croissant', 160, 10, 450), voie('V2', 'croissant', 160, 10, 450), voie('V1', 'decroissant', 220, 10, 620)]);
    expect(colonnesCada({ ligneNom: 'Ligne de Paris-Lyon à Marseille-St-Charles' }, r)).toEqual([
      { cote_sens: 'Marseille-St-Charles', voies: 'V2B, V2', degagement: 5, marge: 5, delai: 10, vitesse: 160, distance: 450 },
      { cote_sens: 'Paris-Lyon', voies: 'V1', degagement: 5, marge: 5, delai: 10, vitesse: 220, distance: 620 },
    ]);
  });

  it('délai relevé à 10 s au-delà de 160 km/h : la marge écrite le complète, la somme tombe juste', () => {
    const r = resultat([voie('V1', 'croissant', 200, 10, 560)], 3, 5);
    const [c] = colonnesCada({ ligneNom: null }, r);
    expect(c).toMatchObject({ cote_sens: 'Sens croissant', degagement: 3, marge: 7, delai: 10 });
    expect(erreurColonne(c)).toBeNull();
  });

  it('refuse une colonne incomplète ou une distance trop courte', () => {
    const ok = { cote_sens: 'Marseille', voies: 'V2B', degagement: 5, marge: 5, delai: 10, vitesse: 160, distance: 450 };
    expect(erreurColonne(ok)).toBeNull();
    expect(erreurColonne({ ...ok, voies: ' ' })).toMatch(/voies/);
    expect(erreurColonne({ ...ok, marge: 6 })).toMatch(/dégagement \+ marge/);
    expect(erreurColonne({ ...ok, distance: 400 })).toMatch(/plus courte/);
  });

  it('date et nom de fichier', () => {
    expect(dateCourte('2026-12-03')).toBe('03/12/26');
    expect(nomFicheCada({ numero: 41227, annonceur_nom: 'Léa Bernard' })).toBe('Fiche-CADA-41227-Lea-Bernard.pdf');
  });

  it('démo : l’ASP envoie une fiche par annonceur, ils signent ; l’agent signe la fiche reçue', async () => {
    remettreDemo();
    const t0 = new Date(2031, 2, 12, 22, 0).getTime();
    const { equipes } = (await demoRpc('asp_mon_equipe', {}, t0)) as { equipes: { id: string; membres: { id: string; nom: string; moi: boolean; code: boolean }[] }[] };
    const e = equipes[0];
    const pour = e.membres.filter((m) => !m.moi && m.code).map((m) => m.id);
    const fiche = { chantier: 'RGI Démo', heure: '22:00', ligne_de: 'A', ligne_a: 'B', colonnes: [], asp_signature: 'data:image/png;base64,AAAA' };
    const r = (await demoRpc('asp_cada_envoyer', { p_equipe: e.id, p_fiche: fiche, p_membres: pour }, t0)) as { ok: boolean; fiches: { numero: number }[] };
    expect(r.ok).toBe(true);
    expect(r.fiches.map((f) => f.numero)).toEqual([41228, 41229, 41230]);
    // Quelqu'un sans code d'accès : refusé.
    const sans = e.membres.find((m) => !m.code)!;
    expect(await demoRpc('asp_cada_envoyer', { p_equipe: e.id, p_fiche: fiche, p_membres: [sans.id] }, t0)).toMatchObject({ ok: false, raison: 'destinataire' });
    type Lu = { envoyees: { signe_le: string | null }[]; recues: { id: string; signe_le: string | null }[] };
    const tout = (t: number) => demoRpc('asp_cada_mes_fiches', {}, t) as Promise<Lu>;
    expect((await tout(t0 + 1000)).envoyees.filter((f) => f.signe_le)).toHaveLength(0);
    expect((await tout(t0 + 60_000)).envoyees.filter((f) => f.signe_le)).toHaveLength(3);
    const recue = (await tout(t0)).recues[0];
    expect(recue.signe_le).toBeNull();
    expect(await demoRpc('asp_cada_signer', { p_id: recue.id, p_signature: 'data:image/png;base64,BBBB' }, t0)).toMatchObject({ ok: true });
    expect(await demoRpc('asp_cada_signer', { p_id: recue.id, p_signature: 'data:image/png;base64,BBBB' }, t0)).toMatchObject({ ok: false, raison: 'deja' });
    remettreDemo();
  });
});
