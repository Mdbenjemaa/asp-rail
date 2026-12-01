/**
 * Exports Excel de l'espace administrateur, à partir du journal des présences :
 * - heures du mois par agent (pour la paie) : chaque poste tenu, son début, sa fin, ses heures et ses heures de nuit ;
 * - présences d'un chantier partagé (pour le client) : qui est venu, en poste de quand à quand, et les appels.
 * Les calculs sont des fonctions pures (testées) ; le chargement lit le serveur avec les droits de l'administrateur.
 */
import type { Feuille } from '../lib/xlsx';
import { sb } from './client';
import type { AppelAdmin, Code, JournalAdmin, PresenceAdmin, SessionAdmin } from './donnees';

/** Un poste tenu : de « en poste » jusqu'au changement suivant (mission finie, en attente, quitté). */
export interface Poste {
  code_id: string | null;
  nom: string;
  session_id: string;
  debut: number;
  /** null : pas de fin notée (téléphone éteint, chantier arrêté avant la fin de mission). */
  fin: number | null;
  mission: string;
}

const FIN_DE_POSTE = new Set(['attente', 'aucune', 'fini', 'quitte']);
const ECART_MAX = 12 * 3600_000;

/** Les postes tenus, d'après le journal (et la dernière présence pour un poste encore en cours). */
export function postesTenus(journal: JournalAdmin[], presences: PresenceAdmin[]): Poste[] {
  const groupes = new Map<string, JournalAdmin[]>();
  for (const j of [...journal].sort((a, b) => Date.parse(a.t) - Date.parse(b.t))) {
    const k = `${j.session_id}|${j.code_id ?? j.nom}`;
    groupes.set(k, [...(groupes.get(k) ?? []), j]);
  }
  const out: Poste[] = [];
  for (const lignes of groupes.values()) {
    let ouvert: Poste | null = null;
    let dernier = 0;
    for (const j of lignes) {
      const t = Date.parse(j.t);
      // Plus de 12 h sans rien après « en poste » : le poste précédent n'a pas de fin notée, un nouveau commence.
      if (j.niveau === 'en-place' && ouvert && t - dernier > ECART_MAX) {
        out.push(ouvert);
        ouvert = null;
      }
      dernier = t;
      if (j.niveau === 'en-place' && !ouvert) {
        ouvert = { code_id: j.code_id, nom: j.nom, session_id: j.session_id, debut: Date.parse(j.t), fin: null, mission: j.etat.replace(/ · [^·]*depuis \d\d:\d\d$/, '') };
      } else if (FIN_DE_POSTE.has(j.niveau) && ouvert) {
        out.push({ ...ouvert, fin: Date.parse(j.t) });
        ouvert = null;
      }
    }
    if (ouvert) {
      const o: Poste = ouvert;
      // Toujours en poste : jusqu'aux dernières nouvelles du téléphone.
      const p = presences.find((x) => x.session_id === o.session_id && x.niveau === 'en-place' && (o.code_id ? x.code_id === o.code_id : x.nom === o.nom));
      out.push({ ...o, fin: p ? Date.parse(p.maj) : null });
    }
  }
  return out.sort((a, b) => a.debut - b.debut);
}

/** Heures de nuit d'un poste : la part entre 21 h et 6 h (heure du téléphone), en millisecondes. */
export function msDeNuit(debut: number, fin: number): number {
  if (fin <= debut) return 0;
  let total = 0;
  const d = new Date(debut);
  // La nuit qui a commencé la veille au soir, puis chaque nuit jusqu'à la fin.
  for (let j = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1); j.getTime() < fin; j = new Date(j.getFullYear(), j.getMonth(), j.getDate() + 1)) {
    const a = new Date(j.getFullYear(), j.getMonth(), j.getDate(), 21).getTime();
    const b = new Date(j.getFullYear(), j.getMonth(), j.getDate() + 1, 6).getTime();
    total += Math.max(0, Math.min(b, fin) - Math.max(a, debut));
  }
  return total;
}

const heures = (ms: number) => Math.round((ms / 3_600_000) * 100) / 100;
const date = (t: number) => new Date(t).toLocaleDateString('fr-FR');
const heure = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const dateHeure = (t: number) => `${date(t)} ${heure(t)}`;

/** Bornes d'un mois « 2026-12 » (heure du téléphone). */
export function bornesMois(mois: string): [number, number] {
  const [a, m] = mois.split('-').map(Number);
  return [new Date(a, m - 1, 1).getTime(), new Date(a, m, 1).getTime()];
}

/** Nom de l'agent : celui de son code aujourd'hui, sinon celui du journal. */
const nomAgent = (p: Poste, codes: Code[]) => codes.find((c) => c.id === p.code_id)?.nom || p.nom || 'Sans nom';

/** Heures du mois par agent : le détail des postes, puis le total. */
export function feuillesHeures(mois: string, postes: Poste[], codes: Code[], sessions: SessionAdmin[]): Feuille[] {
  const [m0, m1] = bornesMois(mois);
  const chantier = (id: string) => sessions.find((s) => s.id === id)?.nom ?? '';
  const detail: Feuille = {
    nom: 'Détail des postes',
    lignes: [['Agent', 'Date', 'Chantier', 'Mission', 'Début', 'Fin', 'Heures', 'dont heures de nuit (21 h – 6 h)']],
    largeurs: [22, 12, 28, 36, 8, 8, 9, 14],
    decimales: [6, 7],
  };
  const totaux = new Map<string, { jours: Set<string>; ms: number; nuit: number; sansFin: number }>();
  const dansMois = postes.filter((p) => p.debut < m1 && (p.fin ?? p.debut) >= m0);
  dansMois.sort((a, b) => nomAgent(a, codes).localeCompare(nomAgent(b, codes), 'fr') || a.debut - b.debut);
  for (const p of dansMois) {
    const nom = nomAgent(p, codes);
    const t = totaux.get(nom) ?? { jours: new Set<string>(), ms: 0, nuit: 0, sansFin: 0 };
    totaux.set(nom, t);
    if (p.fin === null) {
      t.sansFin += 1;
      detail.lignes.push([nom, date(p.debut), chantier(p.session_id), p.mission, heure(p.debut), 'non notée', null, null]);
      continue;
    }
    // Un poste à cheval sur deux mois ne compte que sa part dans le mois.
    const a = Math.max(p.debut, m0);
    const b = Math.min(p.fin, m1);
    const ms = Math.max(0, b - a);
    const nuit = msDeNuit(a, b);
    t.ms += ms;
    t.nuit += nuit;
    t.jours.add(date(a));
    detail.lignes.push([nom, date(p.debut), chantier(p.session_id), p.mission, heure(p.debut), heure(p.fin), heures(ms), heures(nuit)]);
  }
  const total: Feuille = {
    nom: 'Total par agent',
    lignes: [['Agent', 'Jours en poste', 'Heures en poste', 'dont heures de nuit (21 h – 6 h)', 'Postes sans fin notée']],
    largeurs: [22, 14, 15, 14, 14],
    decimales: [2, 3],
  };
  for (const [nom, t] of [...totaux].sort((x, y) => x[0].localeCompare(y[0], 'fr'))) total.lignes.push([nom, t.jours.size, heures(t.ms), heures(t.nuit), t.sansFin || null]);
  const note: Feuille = {
    nom: 'À lire',
    lignes: [
      ['Comment ces heures sont comptées'],
      ['Un poste va du moment où l’agent est « en poste » dans l’appli (chaîne en place, PN gardé, LAM en voie…) jusqu’à la fin de sa mission ou son départ du chantier partagé.'],
      ['Seuls les agents qui ont rejoint un chantier partagé sont comptés. Un poste sans fin notée (téléphone éteint, chantier arrêté) n’est pas compté : vérifie-le avec l’agent.'],
      ['Heures de nuit : la part du poste entre 21 h et 6 h. À rapprocher des feuilles d’heures et des règles de l’entreprise, qui font foi.'],
    ],
    largeurs: [120],
  };
  return [total, detail, note];
}

/** Présences d'un chantier partagé : les postes tenus, ceux venus sans prendre de poste, et les appels. */
export function feuillesChantier(s: SessionAdmin, postes: Poste[], journal: JournalAdmin[], appels: AppelAdmin[], codes: Code[]): Feuille[] {
  const ici = postes.filter((p) => p.session_id === s.id);
  const pres: Feuille = {
    nom: 'Présences',
    lignes: [['Agent', 'Mission', 'En poste', 'Fin de poste', 'Heures']],
    largeurs: [22, 40, 17, 17, 9],
    decimales: [4],
  };
  for (const p of ici) pres.lignes.push([nomAgent(p, codes), p.mission, dateHeure(p.debut), p.fin === null ? 'non notée' : dateHeure(p.fin), p.fin === null ? null : heures(p.fin - p.debut)]);
  // Venus sur le chantier sans jamais être en poste.
  const enPoste = new Set(ici.map((p) => p.code_id ?? p.nom));
  const venus = new Map<string, JournalAdmin>();
  for (const j of journal) if (j.session_id === s.id && j.niveau === 'rejoint' && !enPoste.has(j.code_id ?? j.nom) && !venus.has(j.code_id ?? j.nom)) venus.set(j.code_id ?? j.nom, j);
  for (const j of venus.values()) pres.lignes.push([codes.find((c) => c.id === j.code_id)?.nom || j.nom || 'Sans nom', 'A rejoint le chantier, sans prendre de poste', `rejoint ${dateHeure(Date.parse(j.t))}`, null, null]);

  const ap: Feuille = {
    nom: 'Appels',
    lignes: [['Appel', 'Lancé par', 'Présents', 'Ont répondu']],
    largeurs: [17, 22, 10, 80],
  };
  for (const a of appels.filter((x) => x.session_id === s.id).sort((x, y) => Date.parse(x.lance_le) - Date.parse(y.lance_le))) {
    ap.lignes.push([dateHeure(Date.parse(a.lance_le)), a.par_nom || 'Chef d’équipe', a.reponses.length, a.reponses.map((r) => `${r.nom || 'sans nom'} (${heure(Date.parse(r.repondu_le))})`).join(', ')]);
  }
  return [pres, ap];
}

/** « heures-2026-12.xlsx », « presences-traverses-lieusaint.xlsx ». */
export const nomFichier = (base: string) =>
  `${base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'export'}.xlsx`;

/* ---------- Lecture sur le serveur ---------- */

/** Journal et présences des chantiers de l'entreprise ouverts sur une période. */
export async function chargerPeriode(entreprise: string, debut: number, fin: number) {
  const s = sb();
  const se = await s
    .from('asp_sessions')
    .select('*')
    .eq('entreprise_id', entreprise)
    .lt('cree_le', new Date(fin).toISOString())
    .gt('expire_le', new Date(debut - 86_400_000).toISOString())
    .limit(500);
  if (se.error) throw se.error;
  const sessions = (se.data ?? []) as SessionAdmin[];
  const ids = sessions.map((x) => x.id);
  if (!ids.length) return { sessions, journal: [] as JournalAdmin[], presences: [] as PresenceAdmin[], appels: [] as AppelAdmin[] };
  const [j, p, a] = await Promise.all([
    s
      .from('asp_presence_journal')
      .select('*')
      .in('session_id', ids)
      .gte('t', new Date(debut - 86_400_000).toISOString())
      .lt('t', new Date(fin + 86_400_000).toISOString())
      .order('t', { ascending: true })
      .limit(10_000),
    s.from('asp_presences').select('*').in('session_id', ids),
    s.from('asp_appels').select('id, session_id, par_nom, lance_le, fin_le, reponses:asp_appel_reponses(appareil, nom, repondu_le)').in('session_id', ids).limit(1000),
  ]);
  if (j.error) throw j.error;
  return {
    sessions,
    journal: (j.data ?? []) as JournalAdmin[],
    presences: p.error ? [] : ((p.data ?? []) as PresenceAdmin[]),
    appels: a.error ? [] : ((a.data ?? []) as AppelAdmin[]).map((x) => ({ ...x, reponses: x.reponses ?? [] })),
  };
}

/** Tout le journal d'un chantier partagé. */
export async function chargerChantier(sessionId: string) {
  const s = sb();
  const [j, p, a] = await Promise.all([
    s.from('asp_presence_journal').select('*').eq('session_id', sessionId).order('t', { ascending: true }).limit(10_000),
    s.from('asp_presences').select('*').eq('session_id', sessionId),
    s.from('asp_appels').select('id, session_id, par_nom, lance_le, fin_le, reponses:asp_appel_reponses(appareil, nom, repondu_le)').eq('session_id', sessionId).limit(500),
  ]);
  if (j.error) throw j.error;
  return {
    journal: (j.data ?? []) as JournalAdmin[],
    presences: p.error ? [] : ((p.data ?? []) as PresenceAdmin[]),
    appels: a.error ? [] : ((a.data ?? []) as AppelAdmin[]).map((x) => ({ ...x, reponses: x.reponses ?? [] })),
  };
}
