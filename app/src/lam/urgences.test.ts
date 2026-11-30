import { describe, expect, it } from 'vitest';
import { etapesReflexe, URGENCES } from './urgences';

describe('fiches réflexes LAM / S9 en lecture rapide', () => {
  it('chaque étape a son mot-clé, court, et garde sa phrase complète en détail', () => {
    for (const f of URGENCES) {
      for (const [i, e] of etapesReflexe(f).entries()) {
        expect(e.cle, `${f.id}, étape ${i + 1} sans mot-clé`).not.toBe(e.detail);
        expect(e.cle.split(' ').length, e.cle).toBeLessThanOrEqual(6);
        expect(e.detail).toBe(f.etapes[i]);
      }
    }
  });
  it('les mesures S2B sont écrites en majuscules partout, pour afficher la carte « S2B : arrêter les trains »', () => {
    expect(URGENCES.flatMap((f) => f.etapes).filter((e) => /s2b/i.test(e) && !e.includes('S2B'))).toEqual([]);
  });
});
