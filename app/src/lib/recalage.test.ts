import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  _reinitialiserRecalages,
  ajouterRecalage,
  correction,
  estRecale,
  recalages,
  reperesAutour,
  supprimerRecalage,
  verifierRecalage,
  versAppli,
  versTerrain,
} from './recalage';

let store: Map<string, string>;
beforeEach(() => {
  store = new Map([['asp-data-version', 'v1']]);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  _reinitialiserRecalages();
});

const L = '830000';
const panneau = (pkAppli: number, pkPanneau: number, avant: number | null = null, apres: number | null = null, code = L) =>
  ajouterRecalage({ code, pkAppli, pkPanneau, avant, apres, lonlat: [2.5, 48.8], precision: 4 });
const m = (km: number) => Math.round(km * 1000);

describe('recalage sur un panneau PK', () => {
  it('sans recalage, rien ne change', () => {
    expect(versTerrain(L, 28.618)).toBe(28.618);
    expect(versAppli(L, 28.4)).toBe(28.4);
    expect(estRecale(L, 28.618)).toBe(false);
  });

  it('appli en avance de 200 m : PK juste au panneau, correction qui retombe à zéro aux PN de part et d’autre', () => {
    panneau(28.6, 28.4, 27.9, 29.4);
    expect(m(versTerrain(L, 28.6))).toBe(28400);
    // À mi-chemin du PN d'avant : moitié de l'écart.
    expect(m(correction(L, 28.25))).toBe(-100);
    // Aux PN (PK officiels, donc exacts) et au-delà : plus de correction.
    expect(correction(L, 27.9)).toBe(0);
    expect(correction(L, 29.4)).toBe(0);
    expect(correction(L, 30)).toBe(0);
    expect(correction(L, 27)).toBe(0);
    // Une autre ligne n'est pas touchée.
    expect(correction('272000', 28.6)).toBe(0);
  });

  it('sans repère exact proche : correction sur 2 km de part et d’autre', () => {
    panneau(40, 40.2);
    expect(m(correction(L, 40))).toBe(200);
    expect(m(correction(L, 41))).toBe(100);
    expect(m(correction(L, 39))).toBe(100);
    expect(correction(L, 42.1)).toBe(0);
  });

  it('deux panneaux proches : on passe de l’un à l’autre', () => {
    panneau(10, 9.8);
    panneau(13, 12.9);
    expect(m(correction(L, 11.5))).toBe(-150);
    // Au-delà des panneaux : retour à zéro sur 2 km.
    expect(m(correction(L, 14))).toBe(-50);
    expect(m(correction(L, 9))).toBe(-100);
  });

  it('un PN entre deux panneaux : la correction y retombe à zéro', () => {
    panneau(10, 9.8, null, 11);
    panneau(12, 12.1, 11, null);
    expect(correction(L, 11)).toBe(0);
    expect(m(correction(L, 10.5))).toBe(-100);
    expect(m(correction(L, 11.5))).toBe(50);
  });

  it('un PK tapé (terrain) se place au bon endroit de la géométrie', () => {
    panneau(28.6, 28.4, 27.9, 29.4);
    expect(m(versAppli(L, 28.4))).toBe(28600);
    const x = versAppli(L, 28.2);
    expect(m(versTerrain(L, x))).toBe(28200);
  });

  it('un nouveau panneau à moins de 150 m remplace l’ancien ; on peut supprimer', () => {
    panneau(28.6, 28.5);
    const r = panneau(28.65, 28.45);
    expect(recalages()).toHaveLength(1);
    expect(m(versTerrain(L, 28.65))).toBe(28450);
    supprimerRecalage(r.id);
    expect(recalages()).toHaveLength(0);
    expect(versTerrain(L, 28.65)).toBe(28.65);
  });

  it('un panneau en contradiction avec un voisin le remplace', () => {
    panneau(10, 9.8);
    panneau(10.3, 10.5); // 400 m d'écart de correction sur 300 m : impossible, le plus récent l'emporte.
    expect(recalages().map((r) => r.pkPanneau)).toEqual([10.5]);
    panneau(12, 12.1); // cohérent : gardé.
    expect(recalages()).toHaveLength(2);
  });

  it('gardé sur le téléphone, et ignoré avec de nouvelles données', () => {
    panneau(28.6, 28.4);
    _reinitialiserRecalages();
    expect(m(versTerrain(L, 28.6))).toBe(28400);
    store.set('asp-data-version', 'v2');
    _reinitialiserRecalages();
    expect(versTerrain(L, 28.6)).toBe(28.6);
  });

  it('refuse un écart de plus de 1 km ou un GPS imprécis', () => {
    expect(verifierRecalage(28.6, 28.4, 4)).toEqual({ ecart: expect.closeTo(-0.2, 6) });
    expect(verifierRecalage(28.6, 30, 4)).toHaveProperty('erreur');
    expect(verifierRecalage(28.6, 28.4, 80)).toHaveProperty('erreur');
    expect(verifierRecalage(28.6, null, 4)).toHaveProperty('erreur');
  });

  it('repères exacts autour : PN, gares, ponts… à moins de 2 km, pas les signaux', () => {
    const pts = [
      { pk: 27.9, type: 'pn' },
      { pk: 28.1, type: 'sig_carre' },
      { pk: 28.62, type: 'pont' },
      { pk: 29.4, type: 'gare' },
      { pk: 31, type: 'pn' },
    ];
    expect(reperesAutour(pts, 28.6)).toEqual({ avant: 27.9, apres: 29.4 });
    expect(reperesAutour(pts, 33.5)).toEqual({ avant: null, apres: null });
    // Écart de 380 m : un repère à moins de 760 m ne borne pas (les PK reculeraient).
    expect(reperesAutour(pts, 28.6, -0.38)).toEqual({ avant: null, apres: 29.4 });
  });
});

describe('zones recalées (pour la carte)', () => {
  it('une zone par groupe de panneaux, bornée par les repères exacts', async () => {
    const { zonesRecalees } = await import('./recalage');
    expect(zonesRecalees()).toEqual([]);
    panneau(28.6, 28.4, 27.9, 29.4);
    panneau(50, 50.1);
    expect(zonesRecalees()).toEqual([
      { code: L, lo: 27.9, hi: 29.4 },
      { code: L, lo: 48, hi: 52 },
    ]);
  });
});
