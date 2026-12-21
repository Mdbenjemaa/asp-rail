import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LinePoint } from '../lib/data';
import { questionDuJour, questionsDe } from '../asp/quizStats';
import { MEMO_LAM, REGLES_LAM } from './memo';
import {
  compterTtx,
  controleDsh,
  enregistrerMissionLam,
  etatMissionLam,
  evenementsLam,
  journalTexteLam,
  missionLamParId,
  noterDepeche,
  noterHeureLam,
  nouvelleMissionLam,
  numerosUtilises,
  proposerNumero,
  signalProche,
  supprimerMissionLam,
  titreMissionLam,
  ttxPossible,
  type MissionLam,
  numeroLibre,
} from './mission';
import { EXERCICES_LAM } from './ordre';
import { QUESTIONS_LAM } from './quiz';
import { URGENCES } from './urgences';

const t = (h: number, min: number, j = 25) => new Date(2026, 10, j, h, min).getTime();

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  });
});

describe('missions AP LAM et AP S9 : début et fin seulement', () => {
  it('pas commencée, en cours, terminée ; effacer le début efface la fin', () => {
    let m = nouvelleMissionLam({ type: 'lam', date: '2026-11-25' });
    expect(etatMissionLam(m, t(21, 0))).toBe('Pas commencée');
    m = noterHeureLam(m, 'debut', t(21, 40));
    expect(etatMissionLam(m, t(23, 45))).toBe('En cours depuis 2 h 05');
    m = noterHeureLam(m, 'fin', t(5, 5, 26));
    expect(etatMissionLam(m, t(6, 0, 26))).toBe('Terminée à 05:05 (26/11)');
    expect(noterHeureLam(m, 'debut', null)).toMatchObject({ debut: null, fin: null });
    expect(noterHeureLam(m, 'fin', null)).toMatchObject({ debut: t(21, 40), fin: null });
  });

  it('trains travaux comptés d’un toucher (S9 avec DSh ou SAM), jamais sous zéro', () => {
    const m = nouvelleMissionLam({ type: 's9', outils: ['dsh', 'sam'] });
    expect(ttxPossible(m)).toBe(true);
    expect(ttxPossible(nouvelleMissionLam({ type: 's9', outils: ['cmb', 'obs'] }))).toBe(false);
    expect(ttxPossible(nouvelleMissionLam({ type: 'lam' }))).toBe(false);
    expect(compterTtx(compterTtx(m, 1), 1).ttx).toBe(2);
    expect(compterTtx(m, -1).ttx).toBe(0);
  });

  it('mission notée étape par étape (avant) : relue avec son début, sans ses étapes', () => {
    const ancienne = {
      ...nouvelleMissionLam({ type: 's9', outils: ['sam'] }),
      faits: { briefing: t(21, 30) },
      enCours: null,
      journal: [
        { id: 'a', t: t(21, 30), texte: 'Participer au briefing', etape: 'briefing', type: 'etape' as const },
        { id: 'b', t: t(21, 50), texte: 'Ordre de pose', note: 'RPTx · reçu 93 · donné 24', etape: 'ordre-pose', type: 'depeche' as const },
      ],
    } as unknown as MissionLam;
    delete (ancienne as Partial<MissionLam>).debut;
    enregistrerMissionLam(ancienne);
    const m = missionLamParId(ancienne.id)!;
    expect(m.debut).toBe(t(21, 30));
    expect('faits' in m).toBe(false);
    expect(evenementsLam(m).map((e) => e.texte)).toEqual(['Ordre de pose']);
  });

  it('titre court', () => {
    expect(titreMissionLam(nouvelleMissionLam({ type: 's9', bouclage: 'A3', lieu: { ligne: '830000', ligneNom: null, pk: 47.2, voie: '1', lieu: '' } }))).toBe('AP S9 · A3 · ligne 830 000');
    expect(titreMissionLam(nouvelleMissionLam({ type: 'lam' }))).toBe('AP LAM');
  });
});

describe('carnet de dépêches', () => {
  it('numéro proposé : deux chiffres, jamais à moins de 3 d’un numéro déjà échangé', () => {
    const pris = ['93', '24', '45', '36'];
    for (let k = 0; k < 300; k++) {
      const n = Number(proposerNumero(pris));
      expect(n).toBeGreaterThanOrEqual(10);
      expect(n).toBeLessThanOrEqual(99);
      for (const x of pris) expect(Math.abs(n - Number(x))).toBeGreaterThan(2);
    }
    // Hasard « collé » sur un numéro pris : on en cherche un autre.
    let i = 0;
    const seq = [93 - 10, 94 - 10, 60 - 10].map((v) => (v + 0.5) / 90);
    expect(proposerNumero(['93'], () => seq[i++ % seq.length])).toBe('60');
  });

  it('une dépêche part au carnet et au journal avec ses numéros', () => {
    let m = nouvelleMissionLam({ type: 's9', outils: ['sam'] });
    m = noterDepeche(m, { avec: 'RPTx', objet: 'Ordre de mise en place du bouclage A3', recu: '93', donne: '24' });
    expect(m.depeches[0]).toMatchObject({ avec: 'RPTx', recu: '93', donne: '24' });
    expect(m.depeches[0].etape).toBeUndefined();
    expect(m.journal.at(-1)).toMatchObject({ type: 'depeche', note: 'RPTx · reçu 93 · donné 24' });
    expect(numerosUtilises(m)).toEqual(['93', '24']);
  });

  it('journal partagé : la mission, début et fin, le carnet puis le journal', () => {
    let m = nouvelleMissionLam({ type: 's9', bouclage: 'A3', outils: ['dsh'], rptx: 'M. Jean', date: '2026-11-25' });
    m = noterHeureLam(m, 'debut', t(21, 40));
    m = noterDepeche(m, { avec: 'RPTx', objet: 'Ordre de mise en place', recu: '93', donne: '24' });
    m = compterTtx(m, 1);
    const x = journalTexteLam(m);
    expect(x).toContain('AP S9 · A3');
    expect(x).toContain('Outils : Dispositif de shuntage (DSh)');
    expect(x).toContain('RPTx : M. Jean');
    expect(x).toContain('Début de mission : 21:40');
    expect(x).toContain('Fin de mission : non notée');
    expect(x).toContain('Trains travaux passés : 1');
    expect(x).toMatch(/Dépêches\n\d{2}:\d{2}( \(\d{2}\/\d{2}\))? · Ordre de mise en place · RPTx · reçu 93 · donné 24/);
  });

  it('enregistre, relit et supprime sur le téléphone', () => {
    const m = nouvelleMissionLam({ type: 'lam', engins: 'Pelle 12' });
    enregistrerMissionLam(m);
    expect(missionLamParId(m.id)?.engins).toBe('Pelle 12');
    supprimerMissionLam(m.id);
    expect(missionLamParId(m.id)).toBeNull();
  });
});

describe('contrôle de pose d’un DSh', () => {
  const pts = [
    [47.035, 'sig_carre', 'Sémaphore 47', '', 2.6, 48.5],
    [47.403, 'pn', 'PN 26', '', 2.6, 48.5],
    [46.5, 'sig_vitesse', 'Pancarte', '', 2.6, 48.5],
  ] as LinePoint[];

  it('signal le plus proche (carrés, sémaphores, manœuvre ; pas les pancartes)', () => {
    expect(signalProche(pts, 47.05)).toMatchObject({ nom: 'Sémaphore 47', distance: 15, devant: false });
    expect(signalProche(pts, 46.5)?.nom).toBe('Sémaphore 47');
    expect(signalProche(undefined, 1)).toBeNull();
  });

  it('ne conclut pas sans fiche de ligne et conserve une alerte LGV connue', () => {
    const incomplet = { ficheDisponible: false, signal: null, pn: null };
    expect(controleDsh({ ...incomplet, lgv: false }).niveau).toBe('indisponible');
    expect(controleDsh({ ...incomplet, lgv: true }).niveau).toBe('interdit');
    expect(controleDsh({ ...incomplet, ficheDisponible: true, lgv: false }).niveau).toBe('ok');
  });

  it('LGV interdit ; signal à 30 m ou PN à 3 km à vérifier ; sinon rien de proche', () => {
    const sig = { nom: 'Sémaphore 47', pk: 47.035, distance: 15, devant: false };
    expect(controleDsh({ ficheDisponible: true, lgv: true, signal: null, pn: null }).niveau).toBe('interdit');
    const v = controleDsh({ ficheDisponible: true, lgv: false, signal: sig, pn: { nom: 'PN 26', distance: 353 } });
    expect(v.niveau).toBe('verifier');
    expect(v.points.map((x) => x.titre)).toEqual(['Sémaphore 47 à 15 m', 'PN 26 à 353 m']);
    expect(controleDsh({ ficheDisponible: true, lgv: false, signal: { ...sig, distance: 31 }, pn: { nom: 'PN 26', distance: 3200 } })).toEqual({ niveau: 'ok', points: [] });
    expect(controleDsh({ ficheDisponible: true, lgv: false, signal: null, pn: { nom: 'PN 26', distance: 1250 } }).points[0].titre).toBe('PN 26 à 1,3 km');
  });
});

describe('contenu AP LAM / AP S9', () => {
  it('quiz : identifiants uniques et distincts des autres banques, bonne réponse valide', () => {
    const l = QUESTIONS_LAM.map((q) => q.id);
    expect(new Set(l).size).toBe(l.length);
    const autres = new Set([...questionsDe('asp'), ...questionsDe('pn')].map((q) => q.id));
    expect(l.some((id) => autres.has(id))).toBe(false);
    for (const q of QUESTIONS_LAM) {
      expect(new Set(q.choix).size).toBe(q.choix.length);
      expect(q.choix[q.bonne]).toBeTruthy();
    }
    expect(questionsDe('lam')).toBe(QUESTIONS_LAM);
    expect(QUESTIONS_LAM.map((q) => q.id)).toContain(questionDuJour('lam', '2026-11-25').q.id);
  });

  it('mémo, règles, cas pratiques et fiches réflexes bien formés', () => {
    const s = MEMO_LAM.map((x) => x.id);
    expect(new Set(s).size).toBe(s.length);
    expect(s).toEqual(expect.arrayContaining(['lam-urgences', 'lam-aleas', 's9-dsh', 's9-depeches']));
    expect(REGLES_LAM.length).toBeGreaterThanOrEqual(5);
    for (const e of EXERCICES_LAM) expect(new Set(e.etapes).size).toBe(e.etapes.length);
    expect(new Set(URGENCES.map((f) => f.id)).size).toBe(URGENCES.length);
    expect(URGENCES.some((f) => f.pour === 's9')).toBe(true);
  });
});

describe('numéro de dépêche', () => {
  it('libre seulement sans suite avec ceux déjà échangés (reçu compris)', () => {
    expect(numeroLibre('51', ['50'])).toBe(false);
    expect(numeroLibre('52', ['50'])).toBe(false);
    expect(numeroLibre('53', ['50'])).toBe(true);
    expect(numeroLibre('48', ['50', ''])).toBe(false);
    expect(numeroLibre('', ['50'])).toBe(true);
    for (let k = 0; k < 50; k++) expect(numeroLibre(proposerNumero(['50', '71']), ['50', '71'])).toBe(true);
  });
});
