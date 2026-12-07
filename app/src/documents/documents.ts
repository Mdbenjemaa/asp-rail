/**
 * Documents : le sac à documents de chaque chantier (ISF, CSF, PPSPS, plan de prévention, livret des accès…), rempli
 * par l'admin et ouvert par tous les agents de l'entreprise ; et le dossier personnel de chaque agent (habilitations,
 * autorisation d'accès aux emprises). Ici : les types et les règles (fonctions pures, testées).
 */

export type CategorieChantier = 'isf' | 'csf' | 'ppsps' | 'pdp' | 'acces' | 'plan' | 'autre';
export type CategoriePerso = 'habilitation' | 'emprise' | 'autre';
export type Categorie = CategorieChantier | CategoriePerso;
export type TypeFichier = 'application/pdf' | 'image/jpeg' | 'image/png';

/** Catégories d'un sac de chantier, dans l'ordre où elles s'affichent. */
export const CATEGORIES_CHANTIER: { id: CategorieChantier; nom: string; aide: string }[] = [
  { id: 'isf', nom: 'ISF', aide: 'Instructions de sécurité ferroviaire' },
  { id: 'csf', nom: 'CSF', aide: 'Le document de sécurité du chantier auquel renvoient les ISF' },
  { id: 'ppsps', nom: 'PPSPS', aide: 'Plan particulier de sécurité et de protection de la santé' },
  { id: 'pdp', nom: 'Plan de prévention', aide: 'Risques et mesures entre entreprises' },
  { id: 'acces', nom: 'Livret des accès', aide: 'Accès, cheminements, points de rendez-vous' },
  { id: 'plan', nom: 'Plans et situation', aide: 'Plans, schémas, situation géographique' },
  { id: 'autre', nom: 'Autres documents', aide: 'Tout autre document utile au chantier' },
];

/** Catégories du dossier personnel d'un agent. */
export const CATEGORIES_PERSO: { id: CategoriePerso; nom: string; aide: string }[] = [
  { id: 'habilitation', nom: 'Habilitations', aide: 'Cartes et attestations : TES, SECUFER…' },
  { id: 'emprise', nom: 'Accès aux emprises', aide: 'Autorisation d’accès aux emprises ferroviaires' },
  { id: 'autre', nom: 'Autres documents', aide: 'Tout autre document personnel utile' },
];

export const nomCategorie = (c: Categorie, perso = false) => (perso ? CATEGORIES_PERSO : CATEGORIES_CHANTIER).find((x) => x.id === c)?.nom ?? 'Autres documents';

export interface DocAgent {
  id: string;
  chantier_id: string | null;
  categorie: Categorie;
  titre: string;
  reference: string | null;
  valide_du: string | null;
  valide_au: string | null;
  nom_fichier: string;
  type: TypeFichier;
  taille: number;
  /** Nouvelle version d'un document retiré. */
  remplace: boolean;
  ajoute_par: string;
  par_agent: boolean;
  cree_le: string;
  /** « J'ai lu » de cet agent (documents de chantier). */
  lu_le: string | null;
}

export interface ChantierDocs {
  id: string;
  nom: string;
  ligne: string | null;
  lieu: string | null;
  du: string | null;
  au: string | null;
  documents: DocAgent[];
}

/** Jour local AAAA-MM-JJ d'un instant (heure du téléphone ou de l'ordinateur). */
export function jourLocal(t: number = Date.now()): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Échéance d'un document : bientôt = dans 30 jours ou moins. */
export const JOURS_ALERTE = 30;

export type NiveauValidite = 'perime' | 'bientot' | 'ok';
export interface Validite {
  niveau: NiveauValidite;
  texte: string;
  jours: number;
}

const jourMs = (j: string) => Date.UTC(Number(j.slice(0, 4)), Number(j.slice(5, 7)) - 1, Number(j.slice(8, 10)));
/** Date courte : « 12/03/2027 ». */
export const dateCourte = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}`;

/** Où en est la validité d'un document au jour `aujourdhui` (AAAA-MM-JJ) ; null sans date de fin. */
export function validite(valideAu: string | null, aujourdhui: string): Validite | null {
  if (!valideAu || !/^\d{4}-\d{2}-\d{2}$/.test(valideAu)) return null;
  const jours = Math.round((jourMs(valideAu) - jourMs(aujourdhui)) / 86_400_000);
  if (jours < 0) return { niveau: 'perime', jours, texte: `Périmé depuis le ${dateCourte(valideAu)}` };
  if (jours === 0) return { niveau: 'bientot', jours, texte: 'Dernier jour de validité aujourd’hui' };
  if (jours <= JOURS_ALERTE) return { niveau: 'bientot', jours, texte: `Fin de validité dans ${jours} jour${jours > 1 ? 's' : ''} (le ${dateCourte(valideAu)})` };
  return { niveau: 'ok', jours, texte: `Valable jusqu’au ${dateCourte(valideAu)}` };
}

/** « Lu le 07/12/2026 à 20h41 » (heure du téléphone). */
export function texteLu(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Lu';
  const deux = (n: number) => String(n).padStart(2, '0');
  return `Lu le ${deux(d.getDate())}/${deux(d.getMonth() + 1)}/${d.getFullYear()} à ${deux(d.getHours())}h${deux(d.getMinutes())}`;
}

/** Un document de chantier que l'agent n'a pas encore marqué « J'ai lu ». */
export const aLire = (d: DocAgent) => d.chantier_id !== null && !d.lu_le;

/** Documents rangés par catégorie, dans l'ordre des catégories ; dans chacune, les plus récents d'abord. */
export function parCategorie<T extends { categorie: Categorie; cree_le: string }>(docs: T[], perso = false): { categorie: Categorie; nom: string; docs: T[] }[] {
  const ordre = (perso ? CATEGORIES_PERSO : CATEGORIES_CHANTIER).map((c) => c.id as Categorie);
  return ordre
    .map((c) => ({
      categorie: c,
      nom: nomCategorie(c, perso),
      docs: docs.filter((d) => d.categorie === c || (c === 'autre' && !ordre.includes(d.categorie))).sort((a, b) => b.cree_le.localeCompare(a.cree_le)),
    }))
    .filter((g) => g.docs.length);
}

export interface Alertes {
  /** Documents à lire dans les chantiers suivis. */
  aLire: number;
  /** Documents de chantier suivis périmés. */
  perimesChantier: number;
  /** Mon dossier : périmés, et qui arrivent à échéance. */
  perimesPerso: number;
  bientotPerso: number;
}

export function alertes(chantiers: ChantierDocs[], perso: DocAgent[], suivis: string[], aujourdhui: string): Alertes {
  const suivi = chantiers.filter((c) => suivis.includes(c.id)).flatMap((c) => c.documents);
  const niv = (d: DocAgent) => validite(d.valide_au, aujourdhui)?.niveau;
  return {
    aLire: suivi.filter(aLire).length,
    perimesChantier: suivi.filter((d) => niv(d) === 'perime').length,
    perimesPerso: perso.filter((d) => niv(d) === 'perime').length,
    bientotPerso: perso.filter((d) => niv(d) === 'bientot').length,
  };
}

/** Une ligne pour l'accueil : ce qui demande l'attention, ou null. */
export function texteAlertes(a: Alertes): string | null {
  const t: string[] = [];
  if (a.aLire) t.push(`${a.aLire} document${a.aLire > 1 ? 's' : ''} à lire`);
  if (a.perimesPerso) t.push(`${a.perimesPerso} document${a.perimesPerso > 1 ? 's' : ''} personnel${a.perimesPerso > 1 ? 's' : ''} périmé${a.perimesPerso > 1 ? 's' : ''}`);
  if (a.bientotPerso) t.push(`${a.bientotPerso} à renouveler bientôt`);
  if (a.perimesChantier) t.push(`${a.perimesChantier} document${a.perimesChantier > 1 ? 's' : ''} de chantier périmé${a.perimesChantier > 1 ? 's' : ''}`);
  return t.length ? t.join(' · ') : null;
}

/** « 1,2 Mo », « 350 ko ». */
export function texteTaille(o: number): string {
  if (o >= 1024 * 1024) return `${(o / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
  return `${Math.max(1, Math.round(o / 1024))} ko`;
}

/** Période d'un chantier : « du 05/10/2026 au 13/03/2027 ». */
export function textePeriode(c: Pick<ChantierDocs, 'du' | 'au'>): string | null {
  if (c.du && c.au) return `du ${dateCourte(c.du)} au ${dateCourte(c.au)}`;
  if (c.du) return `depuis le ${dateCourte(c.du)}`;
  if (c.au) return `jusqu’au ${dateCourte(c.au)}`;
  return null;
}

/** Chantiers dans l'ordre de l'écran : ceux que l'agent suit d'abord. */
export function trierChantiers(chantiers: ChantierDocs[], suivis: string[]): ChantierDocs[] {
  return [...chantiers].sort((a, b) => Number(suivis.includes(b.id)) - Number(suivis.includes(a.id)));
}

/** Les fichiers à garder sur le téléphone : documents des chantiers suivis et du dossier personnel. */
export function aGarder(chantiers: ChantierDocs[], perso: DocAgent[], suivis: string[]): DocAgent[] {
  return [...chantiers.filter((c) => suivis.includes(c.id)).flatMap((c) => c.documents), ...perso];
}

/** Lecture d'un document reçu du serveur : null s'il est mal formé. */
export function lireDoc(x: unknown): DocAgent | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const s = (v: unknown) => (typeof v === 'string' ? v : null);
  if (!s(o.id) || !s(o.titre) || !s(o.categorie) || !s(o.nom_fichier) || !s(o.cree_le)) return null;
  const type = o.type === 'image/jpeg' || o.type === 'image/png' ? o.type : 'application/pdf';
  return {
    id: s(o.id)!,
    chantier_id: s(o.chantier_id),
    categorie: s(o.categorie) as Categorie,
    titre: s(o.titre)!,
    reference: s(o.reference),
    valide_du: s(o.valide_du),
    valide_au: s(o.valide_au),
    nom_fichier: s(o.nom_fichier)!,
    type,
    taille: typeof o.taille === 'number' ? o.taille : 0,
    remplace: o.remplace === true,
    ajoute_par: s(o.ajoute_par) ?? '',
    par_agent: o.par_agent === true,
    cree_le: s(o.cree_le)!,
    lu_le: s(o.lu_le),
  };
}
