import { describe, expect, it } from 'vitest';
import { AGE_POSITION_MAX, ajuster, cleMission, lieuPhoto, titrePhoto } from './photos';

const t = (j: number, h: number, m: number) => new Date(2026, 10, j, h, m).getTime();

describe('photos du dossier', () => {
  it('ligne et PK : seulement d’un GPS récent, jamais d’une position posée à la main', () => {
    const ici = { code: '830000', pk: 47.45049, at: t(25, 22, 10) };
    expect(lieuPhoto(ici, t(25, 22, 15))).toEqual({ ligne: '830000', pk: 47.45 });
    expect(lieuPhoto({ ...ici, manuel: true }, t(25, 22, 15))).toBeNull();
    expect(lieuPhoto(ici, t(25, 22, 10) + AGE_POSITION_MAX + 1)).toBeNull();
    expect(lieuPhoto({ code: '830000', pk: 47.4 }, t(25, 22, 15))).toBeNull();
    expect(lieuPhoto(null, t(25, 22, 15))).toBeNull();
  });

  it('légende : numéro, heure, ligne et PK ; la date seulement si la photo n’est pas du jour de la mission', () => {
    expect(titrePhoto({ t: t(25, 22, 15), ligne: '830000', pk: 47.45 }, 1, '2026-11-25')).toBe('Photo 1 · 22:15 · Ligne 830 000 · PK 47+450');
    expect(titrePhoto({ t: t(26, 5, 3) }, 2, '2026-11-25')).toBe('Photo 2 · 26/11 05:03');
  });

  it('taille dans le cadre, sans déformer', () => {
    expect(ajuster(1280, 960, 182, 100)).toEqual({ w: (1280 * 100) / 960, h: 100 });
    expect(ajuster(960, 1280, 182, 100).h).toBe(100);
    const large = ajuster(1280, 400, 182, 100);
    expect(large.w).toBe(182);
    expect(large.h).toBeCloseTo(56.875);
  });

  it('une clé par mission et par sorte de mission', () => {
    expect(cleMission('pn', 'abc')).toBe('pn:abc');
    expect(cleMission('chaine', 'abc')).not.toBe(cleMission('lam', 'abc'));
  });
});
