/**
 * Mission d'agent PN (TES F) : le PN, le chantier, le début et la fin de la mission (les seules heures notées),
 * les passages de mobiles travaux et de LAM comptés d'un toucher, les dérangements et les notes.
 * La fiche de travail, la consigne PN et le livret de service priment ; le carnet du PN fait foi.
 */
import { useMemo } from 'react';
import type { Cloture } from '../archive/cloture';
import { creerCollection, newId } from '../lib/collection';
import type { LinePoint } from '../lib/data';
import { fmtLine, fmtPk } from '../lib/format';
import { duree, heure, heureDans, jourDe } from '../lib/temps';

export { heure, newId };

export type RolePn = 'travaux' | 'franchissement';
export type TypePn = 'SAL2' | 'SAL2B' | 'SAL4' | 'SALFC' | 'SAL0';
/** Boîtier de commutateurs (CSR, FntA, blocage) ou commutateur Marche-Arrêt (et Normal-Secours). */
export type Commande = 'boitier' | 'ma';
/** Passage compté pendant la mission : mobile travaux ou mise en voie d'un LAM. */
export type Passage = 'mobile' | 'lam';

export const ROLE_PN: Record<RolePn, string> = {
  travaux: 'Agent PN en travaux',
  franchissement: 'Agent franchissement mobile travaux',
};
export const TYPE_PN: Record<TypePn, string> = {
  SAL2: 'SAL 2',
  SAL2B: 'SAL 2B',
  SAL4: 'SAL 4',
  SALFC: 'SAL FC',
  SAL0: 'SAL 0',
};

export interface PnInfo {
  /** « 11 », « 26 bis »… */
  numero: string;
  ligne: string | null;
  ligneNom: string | null;
  pk: number | null;
  /** Route et commune (données ouvertes), pour se repérer. */
  lieu: string;
  type: TypePn | null;
  commande: Commande;
  /** Ligne équipée en BAL : commutateurs de blocage. */
  bal: boolean;
  voies: 'double' | 'unique';
}

export interface Evenement {
  id: string;
  t: number;
  texte: string;
  /** Remarque… */
  note?: string;
  /** « etape » et « annulation » : lignes des missions notées étape par étape (versions d'avant), plus montrées. */
  type: 'etape' | 'passage' | 'derangement' | 'note' | 'annulation';
  annule?: number;
}

/** Lignes du journal montrées et exportées : passages, dérangements et notes (pas les anciennes étapes). */
export const evenementsJournal = (m: Mission) => m.journal.filter((e) => e.type !== 'etape' && e.type !== 'annulation').sort((a, b) => a.t - b.t);

export interface Mission {
  id: string;
  created: number;
  updated: number;
  role: RolePn;
  pn: PnInfo;
  date: string;
  horaire: 'jour' | 'nuit';
  contrat: string;
  indice: string;
  cch: string;
  rptx: string;
  notes: string;
  journal: Evenement[];
  /** Passages de mobiles travaux et mises en voie de LAM comptés. */
  passages: number;
  lam: number;
  /** Début et fin de la mission : les seules heures notées. */
  debut: number | null;
  fin: number | null;
  /** Créée par « Nouvelle mission » et pas encore remplie. */
  brouillon?: boolean;
  /** Clôture de fin de mission : archivée et verrouillée. */
  cloture?: Cloture | null;
}

const aujourdhui = () => jourDe(Date.now());

export function nouvelleMission(init: Partial<Mission> = {}): Mission {
  const now = Date.now();
  const h = new Date(now).getHours();
  return {
    id: newId(),
    created: now,
    updated: now,
    role: 'travaux',
    pn: { numero: '', ligne: null, ligneNom: null, pk: null, lieu: '', type: null, commande: 'boitier', bal: false, voies: 'double' },
    date: aujourdhui(),
    horaire: h >= 20 || h < 6 ? 'nuit' : 'jour',
    contrat: '',
    indice: '',
    cch: '',
    rptx: '',
    notes: '',
    journal: [],
    passages: 0,
    lam: 0,
    debut: null,
    fin: null,
    ...init,
  };
}

/** Titre court : « PN 11 · ligne 830 000 ». */
export function titreMission(m: Mission): string {
  const n = m.pn.numero.trim();
  return `${n ? `PN ${n.replace(/^PN\s*/i, '')}` : 'PN sans numéro'}${m.pn.ligne ? ` · ligne ${fmtLine(m.pn.ligne)}` : ''}`;
}

/** Journal de la mission, à envoyer par message ou à recopier dans le carnet du PN. */
export function journalTexte(m: Mission): string {
  const lignes = [
    `Mission PN · ${titreMission(m)}`,
    [
      ROLE_PN[m.role],
      m.pn.type ? TYPE_PN[m.pn.type] : null,
      m.pn.pk !== null ? `PK ${fmtPk(m.pn.pk)}` : null,
      m.pn.lieu || null,
      `${m.date.split('-').reverse().join('/')}${m.horaire === 'nuit' ? ' (nuit)' : ''}`,
    ]
      .filter(Boolean)
      .join(' · '),
    [m.contrat && `Contrat travaux ${m.contrat}`, m.indice && `indice ${m.indice}`, m.cch && `CCh ${m.cch}`, m.rptx && `RPTx ${m.rptx}`].filter(Boolean).join(' · '),
    '',
    `Début de mission : ${m.debut ? heureDans(m.debut, m.date) : 'non noté'}`,
    `Fin de mission : ${m.fin ? heureDans(m.fin, m.date) : 'non notée'}`,
    ...(m.debut && m.fin && m.fin >= m.debut ? [`Durée : ${duree(m.fin - m.debut)}`] : []),
    ...(evenementsJournal(m).length ? ['', ...evenementsJournal(m).map((e) => `${heureDans(e.t, m.date)}  ${e.texte}${e.note ? ` (${e.note})` : ''}`)] : []),
  ];
  if (m.role === 'travaux' && (m.passages || m.lam)) lignes.push('', `Mobiles travaux passés : ${m.passages} · LAM mis en voie : ${m.lam}`);
  lignes.push('', 'Aide-mémoire ASP Rail : le carnet du PN et les dépêches officielles font foi.');
  return lignes.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
}

/** Note l'heure du début ou de la fin de la mission (null : l'efface). Effacer le début efface aussi la fin. */
export function noterHeure(m: Mission, quoi: 'debut' | 'fin', t: number | null): Mission {
  if (quoi === 'debut') return { ...m, debut: t, fin: t === null ? null : m.fin };
  return { ...m, debut: m.debut ?? (t === null ? null : t), fin: t };
}

/** Un passage de plus (ou de moins, pour corriger) : mobile travaux ou LAM mis en voie. */
export function compterPassage(m: Mission, type: Passage, delta: 1 | -1): Mission {
  const cle = type === 'mobile' ? 'passages' : 'lam';
  return { ...m, [cle]: Math.max(0, m[cle] + delta) };
}

/** État en quelques mots : « Pas commencée », « En cours depuis 2 h 05 », « Terminée à 05:12 ». */
export function etatMission(m: Mission, maintenant: number): string {
  if (m.fin) return `Terminée à ${heureDans(m.fin, m.date)}`;
  return m.debut ? `En cours depuis ${duree(maintenant - m.debut)}` : 'Pas commencée';
}

/** Mission notée étape par étape (versions d'avant) : son début est l'heure de sa première étape. */
type Ancienne = Mission & { faits?: Record<string, number>; depeches?: unknown; enCours?: unknown };
function relire(brut: Ancienne): Mission {
  const { faits, depeches: _d, enCours: _e, ...m } = brut;
  if (typeof m.debut === 'number') return m;
  const heures = [...Object.values(faits ?? {}), ...m.journal.filter((e) => e.type === 'etape').map((e) => e.t)].filter(Number.isFinite);
  return { ...m, debut: heures.length ? Math.min(...heures) : (m.fin ?? null) };
}

/* ---------- Stockage sur le téléphone ---------- */

const missions = creerCollection<Mission>('asp-missions-pn-v1', (m) => relire({ ...nouvelleMission(), ...m, pn: { ...nouvelleMission().pn, ...m.pn } }));
/** Enregistre la mission (une ancienne, restaurée d'une sauvegarde, est relue) ; false si le téléphone a refusé. */
export const enregistrerMission = (m: Mission) => missions.enregistrer(relire(m));
export const supprimerMission = missions.supprimer;
export const missionParId = missions.parId;
/** Missions en cours ou à clôturer (les archivées sont dans « Mes archives »). */
export function useMissions(): Mission[] {
  const l = missions.useListe();
  return useMemo(() => l.filter((m) => !m.cloture), [l]);
}
/** Toutes les missions, archivées comprises. */
export const useToutesMissions = missions.useListe;

/** Mission à montrer en grand : la dernière en cours, sinon la plus récente. */
export function missionDuJour(list: Mission[]): Mission | null {
  const recentes = [...list].sort((a, b) => b.updated - a.updated);
  return recentes.find((m) => !m.fin) ?? recentes[0] ?? null;
}


/* ---------- PN des données ouvertes ---------- */

/** « Classe 17 · VC · Bois-le-Roi (77037) » → « VC · Bois-le-Roi » (la classe et le code commune n'aident pas sur le terrain). */
export function lieuPn(detail: string): string {
  return detail
    .split(' · ')
    .filter((x) => !/^Classe\b/i.test(x.trim()))
    .map((x) => x.replace(/\s*\(\d{5}\)\s*$/, '').trim())
    .filter(Boolean)
    .join(' · ');
}

export interface PnProche {
  /** « PN 26 » */
  nom: string;
  numero: string;
  pk: number;
  lieu: string;
  /** Distance le long de la ligne (m). */
  distance: number;
  /** Vers les PK croissants depuis l'agent. */
  devant: boolean;
}

/** Les PN de la ligne les plus proches d'un PK, du plus proche au plus loin. */
export function pnsProches(points: LinePoint[] | undefined, pk: number, n = 3): PnProche[] {
  return (points ?? [])
    .filter((p) => p[1] === 'pn')
    .map((p) => ({
      nom: p[2],
      numero: p[2].replace(/^PN\s*/i, ''),
      pk: p[0],
      lieu: lieuPn(p[3] ?? ''),
      distance: Math.round(Math.abs(p[0] - pk) * 1000),
      devant: p[0] >= pk,
    }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, n);
}

/** Ajoute une note libre au journal. */
export function ajouterNote(m: Mission, texte: string): Mission {
  return { ...m, journal: [...m.journal, { id: newId(), t: Date.now(), texte, type: 'note' }] };
}
