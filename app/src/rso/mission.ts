/**
 * Mission RSO (représentant de la sécurité opérationnelle) : l'ISF, les RCE des entreprises, les phases d'activité
 * avec les mesures prévues à l'ISF par voie (interdiction des circulations → AVIC, mise hors tension caténaire →
 * AMHT, annonce des circulations → AAN), les attestations reçues, les ARF délivrées à chaque RCE et leur restitution,
 * le carnet de dépêches et le journal. Gardée sur le téléphone. L'ISF et les textes en vigueur priment toujours.
 */
import { useMemo } from 'react';
import type { Cloture } from '../archive/cloture';
import { creerCollection, newId } from '../lib/collection';
import { fmtLine, fmtPk } from '../lib/format';
import { duree, heure, heureDans, jourDe } from '../lib/temps';

export { heure };

/** Attestations que le RSO collationne : AVIC (CCh ou agent d'activité), AMHT 9007 (agent caténaire), AAN (ASP ou RPAC). */
export type GenreAttestation = 'AVIC' | 'AMHT' | 'AAN';
export const GENRES: GenreAttestation[] = ['AVIC', 'AMHT', 'AAN'];
export const MESURE: Record<GenreAttestation, string> = {
  AVIC: 'Interdiction des circulations',
  AMHT: 'Mise hors tension caténaire',
  AAN: 'Annonce des circulations',
};
/** Qui remet l'attestation au RSO. */
export const DE_QUI: Record<GenreAttestation, string> = { AVIC: 'CCh ou agent d’activité', AMHT: 'Agent caténaire ou chargé de travaux PEC', AAN: 'ASP ou RPAC' };
/** Comment elle est rendue en fin de travaux. */
export const RENDRE: Record<GenreAttestation, string> = {
  AVIC: 'Assurance de cessation de la voie donnée par dépêche au CCh',
  AMHT: 'Cadre C de l’AMHT complété et remis à l’agent caténaire',
  AAN: 'Cadre C de l’AAN renseigné et remis à l’ASP ou au RPAC',
};

export type Interlocuteur = 'CCh' | 'RCE' | 'ASP' | 'Caténaire' | 'MOE' | 'Autre';
export const INTERLOCUTEURS: Interlocuteur[] = ['CCh', 'RCE', 'ASP', 'Caténaire', 'MOE', 'Autre'];

/** Une mesure prévue à l'ISF pour une phase, sur une voie, entre deux PK. */
export interface MesureIsf {
  id: string;
  genre: GenreAttestation;
  voie: string;
  pkDebut: number | null;
  pkFin: number | null;
}

export interface Phase {
  id: string;
  nom: string;
  mesures: MesureIsf[];
}

export interface Rce {
  id: string;
  nom: string;
  entreprise: string;
  /** Entreprise spécialisée caténaire : son ARF ne porte pas les mesures de protection électrique (cas 3). */
  catenaire: boolean;
}

/** Attestation reçue par le RSO pour une mesure de l'ISF. */
export interface Attestation {
  id: string;
  mesure: string;
  genre: GenreAttestation;
  voie: string;
  pkDebut: number | null;
  pkFin: number | null;
  de: string;
  numero: string;
  t: number;
  /** Rendue en fin de travaux (cadre C, dépêche de cessation). */
  rendue: number | null;
}

/** ARF délivrée par écrit à un RCE pour une phase, et sa restitution (cadre C). */
export interface Arf {
  id: string;
  phase: string;
  rce: string;
  numero: string;
  /** Limites portées sur l'ARF : par voie, les PK les plus restrictifs des attestations reçues. */
  limites: Limite[];
  t: number;
  restituee: number | null;
}

export interface Limite {
  voie: string;
  pkDebut: number | null;
  pkFin: number | null;
  /** Mesures en place sur cette voie (AVIC, AMHT, AAN). */
  genres: GenreAttestation[];
}

export interface Depeche {
  id: string;
  t: number;
  avec: Interlocuteur;
  objet: string;
  recu: string;
  donne: string;
}

export interface EvenementRso {
  id: string;
  t: number;
  texte: string;
  note?: string;
  type: 'attestation' | 'arf' | 'restitution' | 'depeche' | 'note' | 'alea' | 'controle';
}

/** Les vérifications avant et après les travaux (mission RSO du support). */
export const AVANT: { id: string; titre: string; aide: string }[] = [
  { id: 'isf', titre: 'ISF en main, bonne version', aide: 'Numéro, version et période de validité vérifiés. Jamais de travaux sans ISF.' },
  { id: 'briefing', titre: 'Briefing sécurité', aide: 'Réalisé ou suivi, dans la limite de l’ISF.' },
  { id: 'rdv', titre: 'Au point de rendez-vous', aide: 'Passant gris porté, carnets ARF, AVIC, AAN et AMHT avec soi.' },
  { id: 'rce', titre: 'Contact avec les RCE', aide: 'Porteurs d’un passant vert : conditions d’application des mesures examinées ensemble.' },
  { id: 'acteurs', titre: 'Acteurs identifiés', aide: 'Port des passants vérifié (RSO gris, RCE vert…). Accompagnement jusqu’au lieu de travail si l’ISF le prévoit.' },
];
export const APRES: { id: string; titre: string; aide: string }[] = [
  { id: 'raccompagner', titre: 'Personnel raccompagné', aide: 'Ou fait raccompagner, dans le respect des règles de déplacement.' },
  { id: 'site', titre: 'Site vérifié', aide: 'Engins immobilisés, accès fermés, matériels repliés, déchets. Dégradations : photos et avis à l’organisateur.' },
  { id: 'debriefing', titre: 'Débriefing', aide: 'Points positifs, points à améliorer, anomalies et incidents.' },
];

export interface LieuRso {
  ligne: string | null;
  ligneNom: string | null;
  pkDebut: number | null;
  pkFin: number | null;
  lieu: string;
}

export interface MissionRso {
  id: string;
  created: number;
  updated: number;
  lieu: LieuRso;
  date: string;
  horaire: 'jour' | 'nuit';
  /** ISF : numéro (reporté sur les ARF), version, période de validité. */
  isf: string;
  isfValidite: string;
  /** Représentant de la MOE travaux : à appeler en cas d'imprévu ou de demande de modification de l'ISF. */
  moe: string;
  /** Présence du RSO en continu sur le chantier (sauf mention contraire de l'ISF). */
  permanent: boolean;
  /** Cumul avec la mission d'ASP, de surveillant travaux ou d'agent d'activité. */
  cumul: string;
  rces: Rce[];
  phases: Phase[];
  attestations: Attestation[];
  arfs: Arf[];
  /** Vérifications faites (id → heure). */
  faits: Record<string, number>;
  depeches: Depeche[];
  journal: EvenementRso[];
  debut: number | null;
  fin: number | null;
  brouillon?: boolean;
  cloture?: Cloture | null;
}

const aujourdhui = () => jourDe(Date.now());

export function nouvellePhase(nom = '', mesures: MesureIsf[] = []): Phase {
  return { id: newId(), nom, mesures };
}

export function nouvelleMesure(genre: GenreAttestation, lieu?: Partial<LieuRso>, voie = '1'): MesureIsf {
  return { id: newId(), genre, voie, pkDebut: lieu?.pkDebut ?? null, pkFin: lieu?.pkFin ?? null };
}

export function nouvelleMissionRso(init: Partial<MissionRso> = {}): MissionRso {
  const now = Date.now();
  const h = new Date(now).getHours();
  return {
    id: newId(),
    created: now,
    updated: now,
    lieu: { ligne: null, ligneNom: null, pkDebut: null, pkFin: null, lieu: '' },
    date: aujourdhui(),
    horaire: h >= 20 || h < 6 ? 'nuit' : 'jour',
    isf: '',
    isfValidite: '',
    moe: '',
    permanent: true,
    cumul: '',
    rces: [],
    phases: [nouvellePhase('Phase 1', [nouvelleMesure('AVIC')])],
    attestations: [],
    arfs: [],
    faits: {},
    depeches: [],
    journal: [],
    debut: null,
    fin: null,
    ...init,
  };
}

/** « ISF 12 indice B », que l'agent ait écrit « 12 indice B » ou « ISF 12 indice B » ; vide sans ISF. */
export const isfTexte = (m: Pick<MissionRso, 'isf'>) => (m.isf.trim() ? `ISF ${m.isf.trim().replace(/^ISF\s*/i, '')}` : '');

export function titreMissionRso(m: MissionRso): string {
  const ou = m.lieu.ligne ? ` · ligne ${fmtLine(m.lieu.ligne)}` : m.lieu.lieu.trim() ? ` · ${m.lieu.lieu.trim()}` : '';
  return `RSO${isfTexte(m) ? ` · ${isfTexte(m)}` : ''}${ou}`;
}

export const nomRce = (r: Rce | undefined) => (r ? [r.nom.trim(), r.entreprise.trim()].filter(Boolean).join(' · ') || 'RCE' : 'RCE');
export const nomPhase = (p: Phase | undefined, i?: number) => (p?.nom.trim() ? p.nom.trim() : `Phase ${(i ?? 0) + 1}`);
export const pkTexte = (a: number | null, b: number | null) =>
  a === null && b === null ? 'PK à préciser' : `PK ${a !== null ? fmtPk(a) : '?'} → ${b !== null ? fmtPk(b) : '?'}`;

/* ---------- Cas de la phase ---------- */

/**
 * Le cas de la phase, d'après les mesures de l'ISF :
 * - « annonce » : annonce des circulations seule. L'AAN vaut autorisation, l'ASP la remet au RCE ; le RSO n'intervient pas.
 * - « arf » : au moins une interdiction ou une mise hors tension. ARF obligatoire, délivrée par écrit par le RSO à chaque RCE.
 * - « vide » : aucune mesure renseignée.
 */
export type CasPhase = 'annonce' | 'arf' | 'vide';
export function casPhase(p: Phase): CasPhase {
  if (!p.mesures.length) return 'vide';
  return p.mesures.some((x) => x.genre !== 'AAN') ? 'arf' : 'annonce';
}

/** L'attestation reçue (et pas encore rendue) pour une mesure de l'ISF. */
export const attestationDe = (m: MissionRso, mesure: string) => m.attestations.find((a) => a.mesure === mesure && a.rendue === null) ?? null;

/** Mesures de la phase dont l'attestation manque encore. */
export const manquantes = (m: MissionRso, p: Phase) => p.mesures.filter((x) => !attestationDe(m, x.id));

/**
 * Mesures dont un RCE a besoin. Une entreprise spécialisée caténaire assure elle-même sa protection électrique :
 * son ARF ne porte pas l'AMHT (cas 3), qui n'a pas à être attendue pour elle.
 */
export const mesuresPour = (p: Phase, r: Rce | undefined) => p.mesures.filter((x) => !(r?.catenaire && x.genre === 'AMHT'));

// Normaliser aussi la clé de regroupement des limites, pas uniquement le message d’écart.
const voieNormalisee = (voie: string) => voie.trim().toUpperCase().replace(/^V(OIE)?\s*(?=\d|$)/, '');

function erreurVoie(x: MesureIsf, a: Pick<Attestation, 'voie'>): string | null {
  const voie = voieNormalisee(x.voie);
  const recue = voieNormalisee(a.voie);
  if (!voie || !recue || voie === '?' || recue === '?') return 'Voie manquante sur l’ISF ou l’attestation';
  return voie === recue ? null : `Voie ${a.voie} au lieu de ${x.voie} prévue à l’ISF`;
}

const min = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));
const max = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.max(a, b));
/** PK du début et de la fin, dans l'ordre croissant. */
const ordonne = (a: number | null, b: number | null): [number | null, number | null] => (a !== null && b !== null && a > b ? [b, a] : [a, b]);

/**
 * Limites à porter sur l'ARF : pour chaque voie, les PK les plus restrictifs entre l'ISF et les attestations reçues
 * (le plus grand des débuts, le plus petit des fins). Une limite vide (début après fin) est gardée : elle doit alerter.
 */
export function limitesArf(m: MissionRso, p: Phase, r?: Rce): Limite[] {
  const parVoie = new Map<string, Limite>();
  for (const x of mesuresPour(p, r)) {
    const a = attestationDe(m, x.id);
    if (!a || a.genre !== x.genre || erreurVoie(x, a)) return [];
    const [d1, f1] = ordonne(x.pkDebut, x.pkFin);
    const [d2, f2] = ordonne(a.pkDebut, a.pkFin);
    const voie = voieNormalisee(x.voie);
    const deb = max(d1, d2);
    const fin = min(f1, f2);
    const l = parVoie.get(voie);
    if (!l) parVoie.set(voie, { voie, pkDebut: deb, pkFin: fin, genres: [x.genre] });
    else parVoie.set(voie, { voie, pkDebut: max(l.pkDebut, deb), pkFin: min(l.pkFin, fin), genres: [...new Set([...l.genres, x.genre])] });
  }
  return [...parVoie.values()].sort((a, b) => a.voie.localeCompare(b.voie, 'fr', { numeric: true }));
}

export const limiteVide = (l: Limite) => l.pkDebut !== null && l.pkFin !== null && l.pkDebut >= l.pkFin;

/** Écarts entre une attestation reçue et la mesure de l'ISF : autre voie, limites plus courtes. */
export function ecarts(x: MesureIsf, a: Pick<Attestation, 'voie' | 'pkDebut' | 'pkFin'>): string[] {
  const e: string[] = [];
  const erreur = erreurVoie(x, a);
  if (erreur) return [erreur];
  const [d1, f1] = ordonne(x.pkDebut, x.pkFin);
  const [d2, f2] = ordonne(a.pkDebut, a.pkFin);
  if ((d1 !== null && d2 !== null && d2 > d1) || (f1 !== null && f2 !== null && f2 < f1))
    e.push('Limites plus courtes que l’ISF : l’ARF portera ces limites, le travail est autorisé seulement entre elles');
  return e;
}

/** Même vérification pour le résumé, la ligne du RCE, la feuille et l’enregistrement. */
export function bilanArf(m: MissionRso, p: Phase, r?: Rce) {
  const mesures = mesuresPour(p, r);
  const manque = mesures.filter((x) => !attestationDe(m, x.id));
  const limites = limitesArf(m, p, r);
  let blocage: string | null = null;
  if (casPhase(p) !== 'arf' || !mesures.length) blocage = 'Aucune mesure applicable';
  else if (manque.length) blocage = `Obtenir ${manque.map((x) => `l’${x.genre} V${x.voie}`).join(', ')}`;
  else if (!limites.length) blocage = 'Vérifier la voie et la nature des attestations';
  else if (limites.some(limiteVide)) blocage = 'Les limites des attestations et de l’ISF ne se recoupent pas';
  return { limites, blocage, manque };
}

export const pretPour = (m: MissionRso, p: Phase, r: Rce | undefined) => bilanArf(m, p, r).blocage === null;

/** ARF encore en cours (pas restituée). */
export const arfsEnCours = (m: MissionRso) => m.arfs.filter((a) => a.restituee === null);

/* ---------- Ce qu'il faut faire maintenant ---------- */

export interface Prochaine {
  titre: string;
  aide: string;
}

/** La prochaine chose à faire, d'après l'avancement : vérifications, attestations, ARF, restitutions, fin. */
export function prochaine(m: MissionRso): Prochaine {
  if (!m.isf.trim()) return { titre: 'Renseigner l’ISF', aide: 'En aucun cas l’intervention ne peut débuter sans ISF.' };
  const avant = AVANT.find((x) => !m.faits[x.id]);
  if (!m.debut && avant) return { titre: avant.titre, aide: avant.aide };
  if (!m.debut) return { titre: 'Noter le début de mission', aide: 'Les vérifications d’avant travaux sont faites.' };
  if (!m.fin) {
    for (const p of m.phases) {
      if (casPhase(p) !== 'arf') continue;
      if (!m.rces.length) return { titre: 'Renseigner les RCE', aide: 'Ajoute les RCE de l’ISF pour cette phase.' };
      const sans = m.rces.filter((r) => !m.arfs.some((a) => a.phase === p.id && a.rce === r.id));
      if (!sans.length) continue;
      for (const r of sans) {
        const { blocage, manque } = bilanArf(m, p, r);
        if (blocage) return {
          titre: manque.length ? blocage : 'Vérifier les attestations',
          aide: `${nomPhase(p)} · ${nomRce(r)} · ${blocage}`,
        };
      }
      return { titre: `Délivrer l’ARF · ${nomPhase(p)}`, aide: `À ${sans.map(nomRce).join(', ')}.` };
    }
    const enCours = arfsEnCours(m);
    if (enCours.length) return { titre: 'Pendant les travaux', aide: 'Seules les interventions prévues à l’ISF. Toute évolution des mesures : nouvelle ARF, puis cessation de la précédente.' };
    const aRendre = m.attestations.filter((a) => a.rendue === null);
    if (aRendre.length) return { titre: `Rendre ${aRendre.map((a) => `l’${a.genre}`).join(', ')}`, aide: 'Toutes les ARF sont restituées : complète les cadres C et donne la cessation de la voie par dépêche.' };
    const apres = APRES.find((x) => !m.faits[x.id]);
    if (apres) return { titre: apres.titre, aide: apres.aide };
    return { titre: 'Noter la fin de mission', aide: 'ARF restituées, attestations rendues, débriefing fait.' };
  }
  return { titre: 'Mission terminée', aide: 'Partage le journal ou clôture la mission.' };
}

/* ---------- Actions ---------- */

const ev = (texte: string, type: EvenementRso['type'], note?: string): EvenementRso => ({ id: newId(), t: Date.now(), texte, type, note });

export function ajouterEvenement(m: MissionRso, texte: string, type: EvenementRso['type'] = 'note', note?: string): MissionRso {
  return { ...m, journal: [...m.journal, ev(texte, type, note)] };
}

/** Note une attestation reçue pour une mesure de l'ISF (remplace une précédente non rendue de la même mesure). */
export function recevoirAttestation(m: MissionRso, mesure: MesureIsf, a: Pick<Attestation, 'voie' | 'pkDebut' | 'pkFin' | 'de' | 'numero'>): MissionRso {
  const att: Attestation = { ...a, id: newId(), mesure: mesure.id, genre: mesure.genre, t: Date.now(), rendue: null };
  const e = ecarts(mesure, a);
  const note = [a.de.trim() && `de ${a.de.trim()}`, a.numero.trim() && `n° ${a.numero.trim()}`, pkTexte(a.pkDebut, a.pkFin), ...e].filter(Boolean).join(' · ');
  return {
    ...m,
    attestations: [...m.attestations.filter((x) => !(x.mesure === mesure.id && x.rendue === null)), att],
    journal: [...m.journal, ev(`${a.voie.trim() ? `${mesure.genre} voie ${a.voie.trim()}` : mesure.genre} reçue`, 'attestation', note)],
  };
}

export function rendreAttestation(m: MissionRso, id: string, t: number | null = Date.now()): MissionRso {
  const a = m.attestations.find((x) => x.id === id);
  if (!a) return m;
  return {
    ...m,
    attestations: m.attestations.map((x) => (x.id === id ? { ...x, rendue: t } : x)),
    journal: t === null ? m.journal : [...m.journal, ev(`${a.genre}${a.voie ? ` voie ${a.voie}` : ''} rendue`, 'restitution', RENDRE[a.genre])],
  };
}

/** Délivre l'ARF de la phase au RCE, avec les limites les plus restrictives. */
export function delivrerArf(m: MissionRso, phase: Phase, rce: Rce, numero: string): MissionRso {
  const courante = m.phases.find((p) => p.id === phase.id);
  const destinataire = m.rces.find((r) => r.id === rce.id);
  if (!courante || !destinataire || m.fin || m.cloture) return m;
  if (m.arfs.some((a) => a.phase === phase.id && a.rce === rce.id && a.restituee === null)) return m;
  const { limites, blocage } = bilanArf(m, courante, destinataire);
  if (blocage) return m;
  const arf: Arf = { id: newId(), phase: phase.id, rce: rce.id, numero: numero.trim(), limites, t: Date.now(), restituee: null };
  const note = [arf.numero && `n° ${arf.numero}`, isfTexte(m), ...arf.limites.map((l) => `V${l.voie} ${pkTexte(l.pkDebut, l.pkFin)}`)].filter(Boolean).join(' · ');
  return { ...m, arfs: [...m.arfs, arf], journal: [...m.journal, ev(`ARF délivrée à ${nomRce(destinataire)} · ${nomPhase(courante, m.phases.indexOf(courante))}`, 'arf', note)] };
}

export function restituerArf(m: MissionRso, id: string): MissionRso {
  const a = m.arfs.find((x) => x.id === id);
  if (!a) return m;
  const r = m.rces.find((x) => x.id === a.rce);
  return {
    ...m,
    arfs: m.arfs.map((x) => (x.id === id ? { ...x, restituee: Date.now() } : x)),
    journal: [...m.journal, ev(`ARF restituée par ${nomRce(r)}${a.numero ? ` (n° ${a.numero})` : ''}`, 'restitution', 'Cadre C complété')],
  };
}

/** Rendre une attestation alors qu'une ARF est encore en cours : interdit tant que les RCE ne l'ont pas restituée. */
export const peutRendre = (m: MissionRso) => arfsEnCours(m).length === 0;

export function cocher(m: MissionRso, id: string, fait: boolean): MissionRso {
  const faits = { ...m.faits };
  if (fait) faits[id] = Date.now();
  else delete faits[id];
  return { ...m, faits };
}

export function noterHeureRso(m: MissionRso, quoi: 'debut' | 'fin', t: number | null): MissionRso {
  if (quoi === 'debut') return { ...m, debut: t, fin: t === null ? null : m.fin };
  return { ...m, debut: m.debut ?? t, fin: t };
}

const ligneDepeche = (d: Depeche) => `${d.avec}${d.recu ? ` · reçu ${d.recu}` : ''}${d.donne ? ` · donné ${d.donne}` : ''}`;

export function noterDepeche(m: MissionRso, d: Omit<Depeche, 'id' | 't'>): MissionRso {
  const t = Date.now();
  const dep: Depeche = { ...d, id: newId(), t };
  return { ...m, depeches: [...m.depeches, dep], journal: [...m.journal, { id: newId(), t, texte: d.objet, note: ligneDepeche(dep), type: 'depeche' }] };
}

export const numerosUtilises = (m: MissionRso) => m.depeches.flatMap((d) => [d.recu, d.donne]).filter(Boolean);

export function etatMissionRso(m: MissionRso, maintenant: number): string {
  if (m.fin) return `Terminée à ${heureDans(m.fin, m.date)}`;
  const n = arfsEnCours(m).length;
  if (m.debut) return n ? `${n} ARF en cours · depuis ${duree(maintenant - m.debut)}` : `En cours depuis ${duree(maintenant - m.debut)}`;
  return 'Pas commencée';
}

export const evenementsRso = (m: MissionRso) => [...m.journal].sort((a, b) => a.t - b.t);

/** Journal à envoyer par message. */
export function journalTexteRso(m: MissionRso): string {
  const h = (t: number) => heureDans(t, m.date);
  const l: string[] = [titreMissionRso(m)];
  const ou = [m.lieu.ligne ? `Ligne ${fmtLine(m.lieu.ligne)}${m.lieu.ligneNom ? ` (${m.lieu.ligneNom})` : ''}` : '', m.lieu.pkDebut !== null || m.lieu.pkFin !== null ? pkTexte(m.lieu.pkDebut, m.lieu.pkFin) : '', m.lieu.lieu].filter(Boolean);
  if (ou.length) l.push(ou.join(' · '));
  l.push(`${m.date.split('-').reverse().join('/')} · ${m.horaire === 'nuit' ? 'de nuit' : 'de jour'}`);
  if (m.isf.trim()) l.push(`${isfTexte(m)}${m.isfValidite.trim() ? ` (validité ${m.isfValidite.trim()})` : ''}`);
  if (m.moe.trim()) l.push(`MOE travaux : ${m.moe.trim()}`);
  l.push('', `Début de mission : ${m.debut ? h(m.debut) : 'non noté'}`, `Fin de mission : ${m.fin ? h(m.fin) : 'non notée'}`);
  if (m.attestations.length) {
    l.push('', 'Attestations reçues');
    for (const a of [...m.attestations].sort((x, y) => x.t - y.t))
      l.push(`${h(a.t)} · ${a.genre} voie ${a.voie || '?'} · ${pkTexte(a.pkDebut, a.pkFin)}${a.de ? ` · de ${a.de}` : ''}${a.rendue ? ` · rendue à ${h(a.rendue)}` : ''}`);
  }
  if (m.arfs.length) {
    l.push('', 'ARF délivrées');
    for (const a of [...m.arfs].sort((x, y) => x.t - y.t)) {
      const p = m.phases.find((x) => x.id === a.phase);
      l.push(
        `${h(a.t)} · ${nomRce(m.rces.find((r) => r.id === a.rce))} · ${nomPhase(p, p ? m.phases.indexOf(p) : 0)}${a.numero ? ` · n° ${a.numero}` : ''} · ${a.limites.map((x) => `V${x.voie} ${pkTexte(x.pkDebut, x.pkFin)}`).join(', ')}${a.restituee ? ` · restituée à ${h(a.restituee)}` : ' · en cours'}`,
      );
    }
  }
  if (m.depeches.length) {
    l.push('', 'Dépêches');
    for (const d of [...m.depeches].sort((a, b) => a.t - b.t)) l.push(`${h(d.t)} · ${d.objet} · ${ligneDepeche(d)}`);
  }
  const evts = evenementsRso(m).filter((e) => e.type === 'note' || e.type === 'alea' || e.type === 'controle');
  if (evts.length) {
    l.push('', 'Journal');
    for (const e of evts) l.push(`${h(e.t)} · ${e.texte}${e.note ? ` (${e.note})` : ''}`);
  }
  return l.join('\n');
}

/* ---------- Stockage sur le téléphone ---------- */

const relire = (m: MissionRso): MissionRso => {
  const base = nouvelleMissionRso();
  return { ...base, ...m, lieu: { ...base.lieu, ...m.lieu }, faits: m.faits ?? {} };
};
const missions = creerCollection<MissionRso>('asp-missions-rso-v1', relire);
export const enregistrerMissionRso = (m: MissionRso) => missions.enregistrer(relire(m));
export const supprimerMissionRso = missions.supprimer;
export const missionRsoParId = missions.parId;
export function useMissionsRso(): MissionRso[] {
  const l = missions.useListe();
  return useMemo(() => l.filter((m) => !m.cloture), [l]);
}
export const useToutesMissionsRso = missions.useListe;

export function missionRsoDuJour(list: MissionRso[]): MissionRso | null {
  return list.filter((m) => !m.fin).sort((a, b) => b.updated - a.updated)[0] ?? null;
}
