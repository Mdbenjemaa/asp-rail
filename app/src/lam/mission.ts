/**
 * Missions AP LAM et AP S9 : le début et la fin de la mission (les seules heures à noter), le carnet de dépêches
 * (numéro reçu, numéro donné), les passages de train travaux comptés d'un toucher et le journal (notes, situations,
 * urgences), gardés sur le téléphone. La consigne LAM, la fiche de travail, la situation géographique et les textes
 * en vigueur priment toujours.
 */
import { useMemo } from 'react';
import type { Cloture } from '../archive/cloture';
import { creerCollection, newId } from '../lib/collection';
import type { LinePoint } from '../lib/data';
import { fmtLine, fmtPk } from '../lib/format';
import { duree, heure, heureDans, jourDe } from '../lib/temps';

export { heure };

export type TypeMissionLam = 'lam' | 's9';
export type OutilS9 = 'dsh' | 'sam' | 'cmb' | 'obs';
export type Interlocuteur = 'RPTx' | 'CCh' | 'ASP' | 'Autre';

export const TYPE_MISSION: Record<TypeMissionLam, string> = { lam: 'AP LAM', s9: 'AP S9' };
export const OUTIL_S9: Record<OutilS9, string> = {
  dsh: 'Dispositif de shuntage (DSh)',
  sam: 'SAM appuyé d’un pétard',
  cmb: 'Commutateur de blocage',
  obs: 'Observation (signal, voyant, libération de voie)',
};
export const OUTIL_COURT: Record<OutilS9, string> = { dsh: 'DSh', sam: 'SAM + pétard', cmb: 'commutateur', obs: 'observation' };
export const INTERLOCUTEURS: Interlocuteur[] = ['RPTx', 'CCh', 'ASP', 'Autre'];

export interface LieuLam {
  ligne: string | null;
  ligneNom: string | null;
  pk: number | null;
  voie: string;
  lieu: string;
}

export interface Depeche {
  id: string;
  t: number;
  avec: Interlocuteur;
  objet: string;
  /** Numéro reçu de l'interlocuteur. */
  recu: string;
  /** Numéro donné à l'interlocuteur. */
  donne: string;
  /** Missions notées étape par étape (versions d'avant) : l'étape validée, et son annulation éventuelle. */
  etape?: string;
  annulee?: number;
}

export interface EvenementLam {
  id: string;
  t: number;
  texte: string;
  etape?: string;
  note?: string;
  /** « etape » et « annulation » : lignes des missions notées étape par étape (versions d'avant), plus montrées. */
  type: 'etape' | 'depeche' | 'note' | 'passage' | 'urgence' | 'situation' | 'annulation';
  annule?: number;
}

/** Lignes du journal montrées et exportées : dépêches, notes, situations, urgences, passages (pas les anciennes étapes). */
export const evenementsLam = (m: MissionLam) => m.journal.filter((e) => e.type !== 'etape' && e.type !== 'annulation').sort((a, b) => a.t - b.t);

export interface MissionLam {
  id: string;
  created: number;
  updated: number;
  type: TypeMissionLam;
  lieu: LieuLam;
  date: string;
  horaire: 'jour' | 'nuit';
  cch: string;
  rptx: string;
  /** N° de la consigne LAM ou indice de la fiche de travail. */
  consigne: string;
  /** AP LAM : engins (type, n° d'agrément) et leur nombre (3 au plus). */
  engins: string;
  nbLam: 1 | 2 | 3;
  /** AP LAM : mise en voie ou traversée d'un PN. */
  pn: boolean;
  /** AP S9 : repère du bouclage sur la situation géographique (« A3 »). */
  bouclage: string;
  outils: OutilS9[];
  depeches: Depeche[];
  journal: EvenementLam[];
  /** Passages de train travaux (retrait momentané), comptés. */
  ttx: number;
  /** Début et fin de la mission : les seules heures notées. */
  debut: number | null;
  fin: number | null;
  /** Créée par « Nouvelle mission » et pas encore remplie. */
  brouillon?: boolean;
  /** Clôture de fin de mission : archivée et verrouillée. */
  cloture?: Cloture | null;
}

const aujourdhui = () => jourDe(Date.now());

export function nouvelleMissionLam(init: Partial<MissionLam> = {}): MissionLam {
  const now = Date.now();
  const h = new Date(now).getHours();
  return {
    id: newId(),
    created: now,
    updated: now,
    type: 'lam',
    lieu: { ligne: null, ligneNom: null, pk: null, voie: '', lieu: '' },
    date: aujourdhui(),
    horaire: h >= 20 || h < 6 ? 'nuit' : 'jour',
    cch: '',
    rptx: '',
    consigne: '',
    engins: '',
    nbLam: 1,
    pn: false,
    bouclage: '',
    outils: ['dsh', 'sam'],
    depeches: [],
    journal: [],
    ttx: 0,
    debut: null,
    fin: null,
    ...init,
  };
}

/** Le passage d'un TTx n'a de sens que si un DSh ou un SAM est posé. */
export const ttxPossible = (m: MissionLam) => m.type === 's9' && (m.outils.includes('dsh') || m.outils.includes('sam'));

export function titreMissionLam(m: MissionLam): string {
  const ou = m.lieu.ligne ? ` · ligne ${fmtLine(m.lieu.ligne)}` : m.lieu.lieu.trim() ? ` · ${m.lieu.lieu.trim()}` : '';
  if (m.type === 's9') return `AP S9${m.bouclage.trim() ? ` · ${m.bouclage.trim()}` : ''}${ou}`;
  return `AP LAM${ou}`;
}

/**
 * Numéro de dépêche proposé : deux chiffres pris au hasard, jamais déjà utilisé dans la mission, et sans suite avec
 * les numéros déjà échangés ni avec celui qu'on vient de recevoir (au moins 3 d'écart).
 */
/** Le numéro n'a pas de suite (écart de 3 au moins) avec ceux déjà échangés. */
export function numeroLibre(n: string | number, utilises: string[]): boolean {
  const v = typeof n === 'number' ? n : parseInt(n, 10);
  if (!Number.isFinite(v)) return true;
  return utilises.map((x) => parseInt(x, 10)).every((x) => !Number.isFinite(x) || Math.abs(x - v) > 2);
}

export function proposerNumero(utilises: string[], rand: () => number = Math.random): string {
  const ok = (n: number) => numeroLibre(n, utilises);
  for (let k = 0; k < 200; k++) {
    const n = 10 + Math.floor(rand() * 90);
    if (ok(n)) return String(n);
  }
  for (let n = 10; n < 100; n++) if (ok(n)) return String(n);
  return String(10 + Math.floor(rand() * 90));
}

/** Numéros déjà échangés dans la mission (reçus et donnés). */
export const numerosUtilises = (m: MissionLam) => m.depeches.flatMap((d) => [d.recu, d.donne]).filter(Boolean);

const ligneDepeche = (d: Depeche) => `${d.avec}${d.recu ? ` · reçu ${d.recu}` : ''}${d.donne ? ` · donné ${d.donne}` : ''}`;

/** Note une dépêche au carnet et au journal. */
export function noterDepeche(m: MissionLam, d: Omit<Depeche, 'id' | 't' | 'etape' | 'annulee'>): MissionLam {
  const t = Date.now();
  const dep: Depeche = { ...d, id: newId(), t };
  const ev: EvenementLam = { id: newId(), t, texte: d.objet, note: ligneDepeche(dep), type: 'depeche' };
  return { ...m, depeches: [...m.depeches, dep], journal: [...m.journal, ev] };
}

/** Note l'heure du début ou de la fin de la mission (null : l'efface). Effacer le début efface aussi la fin. */
export function noterHeureLam(m: MissionLam, quoi: 'debut' | 'fin', t: number | null): MissionLam {
  if (quoi === 'debut') return { ...m, debut: t, fin: t === null ? null : m.fin };
  return { ...m, debut: m.debut ?? t, fin: t };
}

/** Un train travaux de plus (ou de moins, pour corriger). */
export const compterTtx = (m: MissionLam, delta: 1 | -1): MissionLam => ({ ...m, ttx: Math.max(0, m.ttx + delta) });

/** État en quelques mots : « Pas commencée », « En cours depuis 2 h 05 », « Terminée à 05:12 ». */
export function etatMissionLam(m: MissionLam, maintenant: number): string {
  if (m.fin) return `Terminée à ${heureDans(m.fin, m.date)}`;
  return m.debut ? `En cours depuis ${duree(maintenant - m.debut)}` : 'Pas commencée';
}

/** Ajoute un fait au journal (note libre, situation rencontrée, urgence). */
export function ajouterEvenement(m: MissionLam, texte: string, type: EvenementLam['type'] = 'note', note?: string): MissionLam {
  return { ...m, journal: [...m.journal, { id: newId(), t: Date.now(), texte, type, note }] };
}

/** Journal à envoyer par message : la mission, son début et sa fin, le carnet de dépêches, puis le journal. */
export function journalTexteLam(m: MissionLam): string {
  const l: string[] = [`${titreMissionLam(m)}`];
  const ou = [m.lieu.ligne ? `Ligne ${fmtLine(m.lieu.ligne)}${m.lieu.ligneNom ? ` (${m.lieu.ligneNom})` : ''}` : '', m.lieu.pk != null ? `PK ${fmtPk(m.lieu.pk)}` : '', m.lieu.voie ? `voie ${m.lieu.voie}` : '', m.lieu.lieu].filter(Boolean);
  if (ou.length) l.push(ou.join(' · '));
  l.push(`${m.date.split('-').reverse().join('/')} · ${m.horaire === 'nuit' ? 'de nuit' : 'de jour'}`);
  if (m.type === 'lam' && m.engins.trim()) l.push(`Engins (${m.nbLam}) : ${m.engins.trim()}`);
  if (m.type === 's9') l.push(`Outils : ${m.outils.map((o) => OUTIL_S9[o]).join(', ')}`);
  if (m.consigne.trim()) l.push(`${m.type === 'lam' ? 'Consigne LAM' : 'Fiche de travail'} : ${m.consigne.trim()}`);
  if (m.cch.trim()) l.push(`CCh : ${m.cch.trim()}`);
  if (m.rptx.trim()) l.push(`RPTx : ${m.rptx.trim()}`);
  l.push('', `Début de mission : ${m.debut ? heureDans(m.debut, m.date) : 'non noté'}`, `Fin de mission : ${m.fin ? heureDans(m.fin, m.date) : 'non notée'}`);
  if (m.debut && m.fin && m.fin >= m.debut) l.push(`Durée : ${duree(m.fin - m.debut)}`);
  if (m.type === 's9' && m.ttx) l.push(`Trains travaux passés : ${m.ttx}`);
  if (m.depeches.length) {
    l.push('', 'Dépêches');
    for (const d of [...m.depeches].sort((a, b) => a.t - b.t))
      l.push(`${heureDans(d.t, m.date)} · ${d.objet} · ${ligneDepeche(d)}${d.annulee ? ` [annulée à ${heureDans(d.annulee, m.date)}]` : ''}`);
  }
  const evts = evenementsLam(m).filter((e) => e.type !== 'depeche');
  if (evts.length) {
    l.push('', 'Journal');
    for (const e of evts) l.push(`${heureDans(e.t, m.date)} · ${e.texte}${e.note ? ` (${e.note})` : ''}`);
  }
  return l.join('\n');
}

/* ---------- Stockage sur le téléphone ---------- */

/** Mission notée étape par étape (versions d'avant) : son début est l'heure de sa première étape ou dépêche. */
type AncienneLam = MissionLam & { faits?: Record<string, number>; enCours?: unknown };
function relireLam(brut: AncienneLam): MissionLam {
  const { faits, enCours: _e, ...m } = brut;
  if (typeof m.debut === 'number') return m;
  const heures = [...Object.values(faits ?? {}), ...m.journal.filter((e) => e.type === 'etape' || e.etape).map((e) => e.t)].filter(Number.isFinite);
  return { ...m, debut: heures.length ? Math.min(...heures) : (m.fin ?? null) };
}

const missions = creerCollection<MissionLam>('asp-missions-lam-v1', (m) => relireLam({ ...nouvelleMissionLam(), ...m, lieu: { ...nouvelleMissionLam().lieu, ...m.lieu } }));
/** Enregistre la mission (une ancienne, restaurée d'une sauvegarde, est relue) ; false si le téléphone a refusé. */
export const enregistrerMissionLam = (m: MissionLam) => missions.enregistrer(relireLam(m));
export const supprimerMissionLam = missions.supprimer;
export const missionLamParId = missions.parId;
/** Missions en cours ou à clôturer (les archivées sont dans « Mes archives »). */
export function useMissionsLam(): MissionLam[] {
  const l = missions.useListe();
  return useMemo(() => l.filter((m) => !m.cloture), [l]);
}
/** Toutes les missions, archivées comprises. */
export const useToutesMissionsLam = missions.useListe;

/** La mission à mettre en avant : celle du jour en cours, sinon la plus récente non terminée. */
export function missionLamDuJour(list: MissionLam[]): MissionLam | null {
  const ouvertes = list.filter((m) => !m.fin).sort((a, b) => b.updated - a.updated);
  return ouvertes[0] ?? null;
}

/* ---------- Contrôle de pose d'un DSh, d'après les données ouvertes ---------- */

export interface SignalProche {
  nom: string;
  pk: number;
  /** Distance le long de la ligne (m). */
  distance: number;
  devant: boolean;
}

/** Le signal (carré, sémaphore, manœuvre…) le plus proche d'un PK. */
export function signalProche(points: LinePoint[] | undefined, pk: number): SignalProche | null {
  let best: SignalProche | null = null;
  for (const p of points ?? []) {
    if (p[1] !== 'sig_carre' && p[1] !== 'sig_autre') continue;
    const distance = Math.round(Math.abs(p[0] - pk) * 1000);
    if (!best || distance < best.distance) best = { nom: p[2], pk: p[0], distance, devant: p[0] >= pk };
  }
  return best;
}

export type NiveauDsh = 'indisponible' | 'interdit' | 'verifier' | 'ok';
export interface ControleDsh {
  niveau: NiveauDsh;
  /** Ce que la position laisse voir, du plus grave au moins grave. */
  points: { niveau: NiveauDsh; titre: string; texte: string }[];
}

/** Seuil au-delà duquel un PN n'est plus signalé (zone d'annonce, à vérifier au schéma de ligne). */
const PN_ZONE = 3000;

/**
 * Indications de la position sur la pose d'un DSh : LGV (interdit), signal à moins de 30 m (le sens n'est pas connu :
 * à vérifier), PN à moins de 3 km (zone d'annonce possible). Le schéma de ligne et la situation géographique priment.
 */
export function controleDsh(c: { ficheDisponible: boolean; lgv: boolean; signal: SignalProche | null; pn: { nom: string; distance: number } | null }): ControleDsh {
  const points: ControleDsh['points'] = [];
  if (c.lgv) points.push({ niveau: 'interdit', titre: 'Ligne à grande vitesse', texte: 'La pose d’un DSh est interdite sur LGV.' });
  if (c.signal && c.signal.distance <= 30)
    points.push({ niveau: 'verifier', titre: `${c.signal.nom} à ${c.signal.distance} m`, texte: 'DSh interdit dans les 30 m en aval d’un signal : vérifie le sens de la voie.' });
  if (c.pn && c.pn.distance <= PN_ZONE)
    points.push({
      niveau: 'verifier',
      titre: `${c.pn.nom} à ${c.pn.distance < 1000 ? `${c.pn.distance} m` : `${(c.pn.distance / 1000).toFixed(1).replace('.', ',')} km`}`,
      texte: 'Zone d’annonce du PN possible : regarde au schéma de ligne si l’annonce est par CdV seuls (DSh interdit) ou pédales + CdV.',
    });
  const niveau: NiveauDsh = c.lgv ? 'interdit' : !c.ficheDisponible ? 'indisponible' : points.length ? 'verifier' : 'ok';
  return { niveau, points };
}
