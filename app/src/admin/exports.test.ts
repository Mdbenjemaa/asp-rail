import { describe, expect, it } from 'vitest';
import type { Code, JournalAdmin, PresenceAdmin, SessionAdmin } from './donnees';
import { feuillesChantier, feuillesHeures, msDeNuit, nomFichier, postesTenus } from './exports';

const T = (j: number, h: number, m = 0) => new Date(2026, 11, j, h, m).toISOString();
let n = 0;
const J = (code: string, niveau: string, t: string, etat = '', session = 's1'): JournalAdmin => ({ id: ++n, session_id: session, code_id: code, nom: code === 'c1' ? 'Karim B.' : 'Nadia R.', niveau, etat, t });
const codes = [{ id: 'c1', nom: 'Karim B.' }, { id: 'c2', nom: 'Nadia R.' }] as Code[];
const sessions = [{ id: 's1', nom: 'Traverses Lieusaint' }] as SessionAdmin[];

describe('exports : postes tenus et heures', () => {
  it('un poste va de « en poste » au changement suivant ; un titre qui change ne coupe pas le poste', () => {
    const journal = [
      J('c1', 'rejoint', T(1, 21, 30)),
      J('c1', 'en-place', T(1, 22), 'Annonceur A1 · En place depuis 22:00'),
      J('c1', 'en-place', T(1, 23), 'Annonceur A1 · voie 2 · En place depuis 22:00'),
      J('c1', 'fini', T(2, 5, 30), 'Annonceur A1 · Fin de poste'),
    ];
    const p = postesTenus(journal, []);
    expect(p).toHaveLength(1);
    expect(p[0].mission).toBe('Annonceur A1');
    expect((p[0].fin! - p[0].debut) / 3_600_000).toBe(7.5);
  });

  it('toujours en poste : jusqu’aux dernières nouvelles ; sans nouvelles : fin non notée', () => {
    const journal = [J('c1', 'en-place', T(3, 22), 'ASP · Chaîne en place depuis 22:00'), J('c2', 'en-place', T(3, 22), 'PN 12 · PN gardé depuis 22:00')];
    const presences = [{ session_id: 's1', code_id: 'c1', niveau: 'en-place', maj: T(4, 1) }] as PresenceAdmin[];
    const p = postesTenus(journal, presences);
    expect(p.find((x) => x.code_id === 'c1')!.fin).toBe(Date.parse(T(4, 1)));
    expect(p.find((x) => x.code_id === 'c2')!.fin).toBeNull();
  });

  it('heures de nuit : la part entre 21 h et 6 h, sur une ou deux nuits', () => {
    const h = (a: string, b: string) => msDeNuit(Date.parse(a), Date.parse(b)) / 3_600_000;
    expect(h(T(1, 22), T(2, 5, 30))).toBe(7.5);
    expect(h(T(1, 18), T(1, 23))).toBe(2);
    expect(h(T(2, 4), T(2, 9))).toBe(2);
    expect(h(T(2, 8), T(2, 17))).toBe(0);
    expect(h(T(1, 20), T(3, 7))).toBe(18);
  });

  it('heures du mois : total par agent, détail, poste à cheval sur deux mois coupé, fin non notée signalée', () => {
    const journal = [
      J('c1', 'en-place', T(1, 22), 'Annonceur A1 · En place depuis 22:00'),
      J('c1', 'fini', T(2, 6)),
      J('c1', 'en-place', T(2, 22), 'Annonceur A1 · En place depuis 22:00'),
      J('c1', 'quitte', T(3, 4)),
      J('c2', 'en-place', T(31, 22), 'PN 12 · PN gardé depuis 22:00'),
      J('c2', 'fini', new Date(2027, 0, 1, 6).toISOString()),
      J('c2', 'en-place', T(15, 22), 'PN 7'),
    ];
    const [total, detail] = feuillesHeures('2026-12', postesTenus(journal, []), codes, sessions);
    expect(total.lignes).toEqual([
      ['Agent', 'Jours en poste', 'Heures en poste', 'dont heures de nuit (21 h – 6 h)', 'Postes sans fin notée'],
      ['Karim B.', 2, 14, 14, null],
      ['Nadia R.', 1, 2, 2, 1],
    ]);
    expect(detail.lignes[1]).toEqual(['Karim B.', '01/12/2026', 'Traverses Lieusaint', 'Annonceur A1', '22:00', '06:00', 8, 8]);
    expect(detail.lignes.find((l) => l[5] === 'non notée')?.[0]).toBe('Nadia R.');
  });

  it('présences d’un chantier : postes, venus sans poste, appels', () => {
    const journal = [J('c1', 'rejoint', T(1, 21)), J('c1', 'en-place', T(1, 22), 'Annonceur A1 · En place depuis 22:00'), J('c1', 'fini', T(2, 6)), J('c2', 'rejoint', T(1, 21, 15))];
    const appels = [{ id: 'a1', session_id: 's1', par_nom: 'Chef', lance_le: T(1, 23), fin_le: T(1, 23, 15), reponses: [{ appareil: 'x', nom: 'Karim B.', repondu_le: T(1, 23, 1) }] }];
    const [pres, ap] = feuillesChantier(sessions[0], postesTenus(journal, []), journal, appels, codes);
    expect(pres.lignes[1]).toEqual(['Karim B.', 'Annonceur A1', '01/12/2026 22:00', '02/12/2026 06:00', 8]);
    expect(pres.lignes[2][0]).toBe('Nadia R.');
    expect(ap.lignes[1]).toEqual(['01/12/2026 23:00', 'Chef', 1, 'Karim B. (23:01)']);
  });

  it('nom de fichier sans accents ni espaces', () => {
    expect(nomFichier('Présences · Traverses Lieusaint')).toBe('presences-traverses-lieusaint.xlsx');
  });
});
