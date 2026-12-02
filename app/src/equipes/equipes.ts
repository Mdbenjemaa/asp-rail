/**
 * Équipes d'annonce : préparation de l'import (admin) et lecture de « mon équipe » (agents).
 */
import type { FicheLue, Role } from './fiche';
import { cle, trouver } from './noms';

export const NOM_ROLE: Record<Role, string> = { asp: 'ASP', annonceur: 'Annonceur', doublon: 'Doublon', dispatch: 'Dispatch' };
export type Motif = 'absent' | 'malade' | 'retard' | 'autre';
export const MOTIFS: [Motif, string][] = [
  ['absent', 'Absent'],
  ['malade', 'Malade'],
  ['retard', 'En retard'],
  ['autre', 'Autre'],
];
export const NOM_MOTIF: Record<Motif, string> = Object.fromEntries(MOTIFS) as Record<Motif, string>;

/** Même personne, quel que soit l'ordre (« MARTIN Paul » et « Paul Martin ») ; deux mots au moins en commun. */
export function memePersonne(a: string, b: string): boolean {
  const x = new Set(cle(a).split(' ').filter(Boolean));
  const y = new Set(cle(b).split(' ').filter(Boolean));
  const [petit, grand] = x.size <= y.size ? [x, y] : [y, x];
  return petit.size >= 2 && [...petit].every((w) => grand.has(w));
}

export interface AgentPlanning {
  nom: string;
  tel: string | null;
  code_id: string | null;
}
export interface CodeAgent {
  id: string;
  nom: string;
}

export interface MembrePrep {
  /** Nom tel qu'écrit sur la fiche. */
  nom_fiche: string;
  /** Nom complet (planning) si retrouvé, sinon celui de la fiche. */
  nom: string;
  tel: string | null;
  role: Role;
  vl: boolean;
  /** Sous-groupe de l'équipe (« ANGES P95 »). */
  groupe: string | null;
  code_id: string | null;
}
export interface EquipePrep {
  nom: string;
  rdv: string | null;
  pk: string | null;
  consignes: string[];
  membres: MembrePrep[];
}
export interface FichePrep {
  chantier: string;
  date: string;
  nuit: boolean;
  equipes: EquipePrep[];
}

const seul = <T>(liste: T[]): T | null => (liste.length === 1 ? liste[0] : null);

/**
 * Nom complet, téléphone et code de chaque personne de la fiche. Le code : celui que l'admin a gardé pour ce nom aux
 * imports précédents (l'appli s'en souvient), sinon celui du planning de la semaine, sinon celui dont le nom correspond.
 */
export function preparerFiche(lue: FicheLue, planning: AgentPlanning[], codes: CodeAgent[], souvenirs: Map<string, string> = new Map()): FichePrep {
  return {
    chantier: lue.chantier,
    date: lue.date ?? '',
    nuit: lue.nuit,
    equipes: lue.equipes.map((e) => ({
      nom: e.nom,
      rdv: e.rdv,
      pk: e.pk,
      consignes: e.consignes,
      membres: e.membres.map((m) => {
        const p = trouver(m.nom, planning, (x) => x.nom);
        const garde = souvenirs.get(cle(m.nom));
        const code =
          (garde ? codes.find((c) => c.id === garde) : null) ??
          (p?.code_id ? codes.find((c) => c.id === p.code_id) : null) ??
          trouver(m.nom, codes, (c) => c.nom) ??
          (p ? seul(codes.filter((c) => memePersonne(c.nom, p.nom))) : null);
        return { nom_fiche: m.nom, nom: p?.nom ?? m.nom, tel: m.tel ?? p?.tel ?? null, role: m.role, vl: m.vl, groupe: m.groupe ?? null, code_id: code?.id ?? null };
      }),
    })),
  };
}

/** Codes gardés par l'admin aux imports précédents : nom de la fiche → code (le plus récent d'abord). */
export function souvenirsDeNoms(membres: { nom_fiche: string | null; code_id: string | null }[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const x of membres) if (x.nom_fiche && x.code_id && !m.has(cle(x.nom_fiche))) m.set(cle(x.nom_fiche), x.code_id);
  return m;
}

/** Codes choisis deux fois sur une même fiche (un agent n'est que dans une équipe par jour). */
export function codesEnDouble(f: FichePrep): Set<string> {
  const vus = new Set<string>();
  const doubles = new Set<string>();
  for (const e of f.equipes)
    for (const m of e.membres) {
      if (!m.code_id) continue;
      if (vus.has(m.code_id)) doubles.add(m.code_id);
      vus.add(m.code_id);
    }
  return doubles;
}

/** Ce qu'attend le serveur (asp_importer_fiche). */
export function envoiFiche(f: FichePrep, fichier: string) {
  return {
    date: f.date,
    nuit: f.nuit,
    chantier: f.chantier.trim(),
    fichier,
    consignes: [...new Set(f.equipes.flatMap((e) => e.consignes))],
    equipes: f.equipes.map((e) => ({
      nom: e.nom,
      rdv: e.rdv,
      pk: e.pk,
      consignes: e.consignes,
      membres: e.membres.map((m) => ({ nom: m.nom, nom_fiche: m.nom_fiche, tel: m.tel, role: m.role, vl: m.vl, groupe: m.groupe, code_id: m.code_id })),
    })),
  };
}

/** Agents du planning ETF reliés à leur code (même nom, dans n'importe quel ordre, un seul code possible). */
export function relierPlanning(agents: { nom: string; numero: string; jours: string[][] }[], codes: CodeAgent[]) {
  return agents.map((a) => ({
    nom: a.nom,
    tel: a.numero || null,
    code_id: seul(codes.filter((c) => memePersonne(c.nom, a.nom)))?.id ?? null,
    jours: a.jours,
  }));
}

/* ---------- Côté agent : mon équipe ---------- */

export interface MembreEquipe {
  id: string;
  nom: string;
  tel: string | null;
  role: Role;
  vl: boolean;
  /** Sous-groupe de l'équipe (« ANGES P95 »). */
  groupe?: string | null;
  source: 'fiche' | 'ajout';
  ajoute_par: string | null;
  moi: boolean;
  /** A un code d'accès (sinon : à créer par l'admin). */
  code: boolean;
  retire_le: string | null;
  retire_motif: Motif | null;
  retire_commentaire: string | null;
  retire_par: string | null;
}
export interface MonEquipe {
  id: string;
  date: string;
  nom: string;
  rdv: string | null;
  pk: string | null;
  chantier: string;
  nuit: boolean;
  consignes: string[];
  mon_role: Role;
  membres: MembreEquipe[];
}

export const presents = (e: MonEquipe) => e.membres.filter((m) => !m.retire_le);
export const retires = (e: MonEquipe) => e.membres.filter((m) => m.retire_le);
/** Annonceurs et doublons présents (hors ASP et dispatch). */
export const nbAnnonceurs = (e: MonEquipe) => presents(e).filter((m) => m.role === 'annonceur' || m.role === 'doublon').length;
/** L'ASP de l'équipe peut ajouter et retirer. */
export const jeSuisAsp = (e: MonEquipe) => e.mon_role === 'asp';

/* ---------- Jours (AAAA-MM-JJ, heure locale) ---------- */

export const jourIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const deIso = (s: string) => {
  const [a, m, j] = s.split('-').map(Number);
  return new Date(a, m - 1, j);
};
export const decaler = (s: string, n: number) => {
  const d = deIso(s);
  return jourIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};
/** Lundi de la semaine d'un jour. */
export const lundiDe = (s: string) => decaler(s, -((deIso(s).getDay() + 6) % 7));

/** « Nuit du mer. 12/03 » / « Jour du jeu. 13/03 ». */
export function titreDate(date: string, nuit: boolean): string {
  const [a, m, j] = date.split('-').map(Number);
  const d = new Date(a, m - 1, j);
  const jour = d.toLocaleDateString('fr-FR', { weekday: 'short' });
  return `${nuit ? 'Nuit' : 'Jour'} du ${jour} ${String(j).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

/** Message pour l'ASP quand l'ajout est refusé. */
export function texteRefus(r: { raison?: string; equipe?: string | null; asp?: string | null }): string {
  if (r.raison === 'deja')
    return r.equipe ? `Déjà dans l’équipe « ${r.equipe} »${r.asp ? ` de ${r.asp}` : ''} ce jour-là : elle doit d’abord le retirer.` : 'Déjà dans une autre équipe ce jour-là.';
  if (r.raison === 'demo') return 'Mode démo : rien n’est enregistré.';
  if (r.raison === 'acces') return 'Seul l’ASP de l’équipe peut la modifier.';
  if (r.raison === 'motif') return 'Choisis un motif (et écris-le pour « Autre »).';
  if (r.raison === 'soi') return 'Tu ne peux pas te retirer toi-même.';
  return 'Modification impossible pour le moment.';
}
