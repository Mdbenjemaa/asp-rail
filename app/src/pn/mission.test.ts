import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LinePoint } from '../lib/data';
import { heureDans } from '../lib/temps';
import {
  ajouterNote,
  compterPassage,
  enregistrerMission,
  etatMission,
  evenementsJournal,
  journalTexte,
  lieuPn,
  missionParId,
  nouvelleMission,
  noterHeure,
  pnsProches,
  supprimerMission,
  titreMission,
  type Mission,
} from './mission';

const mission = (pn: Partial<Mission['pn']> = {}, init: Partial<Mission> = {}) => {
  const m = nouvelleMission(init);
  return { ...m, pn: { ...m.pn, ...pn } };
};
const t = (h: number, min: number, j = 25) => new Date(2026, 10, j, h, min).getTime();

describe('mission PN : début et fin seulement', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      clear: () => m.clear(),
    });
  });

  it('pas commencée, en cours, terminée ; effacer le début efface la fin', () => {
    let m = mission({}, { date: '2026-11-25' });
    expect(etatMission(m, t(21, 0))).toBe('Pas commencée');
    m = noterHeure(m, 'debut', t(21, 40));
    expect(etatMission(m, t(23, 45))).toBe('En cours depuis 2 h 05');
    m = noterHeure(m, 'fin', t(5, 5, 26));
    expect(etatMission(m, t(6, 0, 26))).toBe('Terminée à 05:05 (26/11)');
    expect(noterHeure(m, 'fin', null)).toMatchObject({ debut: t(21, 40), fin: null });
    expect(noterHeure(m, 'debut', null)).toMatchObject({ debut: null, fin: null });
    // Fin notée sans début : le début prend la même heure.
    expect(noterHeure(mission(), 'fin', t(5, 0, 26))).toMatchObject({ debut: t(5, 0, 26), fin: t(5, 0, 26) });
  });

  it('passages comptés d’un toucher, sans heure, jamais sous zéro', () => {
    let m = compterPassage(compterPassage(mission(), 'mobile', 1), 'mobile', 1);
    m = compterPassage(m, 'lam', 1);
    expect([m.passages, m.lam]).toEqual([2, 1]);
    expect(compterPassage(compterPassage(m, 'lam', -1), 'lam', -1).lam).toBe(0);
    expect(m.journal).toEqual([]);
  });

  it('heure après minuit : avec la date', () => {
    const m = { ...mission(), date: '2026-11-25' };
    expect(heureDans(t(0, 10, 26), m.date)).toBe('00:10 (26/11)');
    expect(heureDans(t(23, 50), m.date)).toBe('23:50');
  });

  it('le journal partagé : le PN, le début et la fin, les notes ; pas d’étapes', () => {
    let m = mission({ numero: '11', ligne: '830000', lieu: 'VC · La Rochette' }, { date: '2026-11-25' });
    expect(journalTexte(m)).toContain('Fin de mission : non notée');
    m = noterHeure(noterHeure(m, 'debut', t(21, 40)), 'fin', t(5, 5, 26));
    m = ajouterNote(m, 'Barrière lente côté route');
    m = compterPassage(m, 'mobile', 1);
    const x = journalTexte(m);
    expect(titreMission(m)).toBe('PN 11 · ligne 830 000');
    expect(x).toContain('PN 11');
    expect(x).toContain('Début de mission : 21:40');
    expect(x).toContain('Fin de mission : 05:05 (26/11)');
    expect(x).toContain('Durée : 7 h 25');
    expect(x).toContain('Barrière lente côté route');
    expect(x).toContain('Mobiles travaux passés : 1 · LAM mis en voie : 0');
  });

  it('mission notée étape par étape (avant) : relue avec son début, sans ses étapes', () => {
    const ancienne = {
      ...mission({ numero: '26' }),
      faits: { briefing: t(21, 30), ordre: t(21, 50) },
      depeches: { ordre: 'D 12' },
      enCours: null,
      journal: [
        { id: 'a', t: t(21, 30), texte: 'Participer au briefing', etape: 'briefing', type: 'etape' as const },
        { id: 'b', t: t(22, 0), texte: 'Dérangement constaté', type: 'derangement' as const },
      ],
      fin: t(5, 0, 26),
    } as unknown as Mission;
    delete (ancienne as Partial<Mission>).debut;
    enregistrerMission(ancienne);
    const m = missionParId(ancienne.id)!;
    expect(m.debut).toBe(t(21, 30));
    expect(m.fin).toBe(t(5, 0, 26));
    expect('faits' in m).toBe(false);
    expect(evenementsJournal(m).map((e) => e.texte)).toEqual(['Dérangement constaté']);
    expect(journalTexte(m)).not.toContain('briefing');
  });

  it('enregistre, relit et supprime la mission sur le téléphone', () => {
    const m = mission({ numero: '26' });
    enregistrerMission(m);
    expect(missionParId(m.id)?.pn.numero).toBe('26');
    supprimerMission(m.id);
    expect(missionParId(m.id)).toBeNull();
  });
});

describe('PN des données ouvertes', () => {
  it('lieuPn garde la voie et la commune', () => {
    expect(lieuPn('Classe 17 · VC · La Rochette (77389)')).toBe('VC · La Rochette');
    expect(lieuPn('')).toBe('');
  });

  it('pnsProches trie par distance et indique le sens', () => {
    const pts: LinePoint[] = [
      [40.5, 'pn', 'PN 26', 'Classe 17 · VC · La Rochette (77389)', 2.6, 48.5],
      [41.2, 'gare', 'Melun', '', 2.65, 48.53],
      [40.15, 'pn', 'PN 25', 'Classe 17 · RD 39 · Melun (77288)', 2.6, 48.5],
      [43, 'pn', 'PN 27', '', 2.6, 48.5],
    ] as LinePoint[];
    const r = pnsProches(pts, 40.3);
    expect(r.map((p) => p.nom)).toEqual(['PN 25', 'PN 26', 'PN 27']);
    expect(r[0]).toMatchObject({ numero: '25', distance: 150, devant: false, lieu: 'RD 39 · Melun' });
    expect(r[1].devant).toBe(true);
    expect(pnsProches(undefined, 1)).toEqual([]);
  });
});
