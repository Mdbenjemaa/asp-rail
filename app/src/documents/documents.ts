/**
 * Documents : la fiche de chaque chantier (formations nécessaires, ISF, CSF, PPSPS, accueil sécurité…), mise à jour par
 * l'admin ou par les responsables du chantier, et consultée par tous les agents de l'entreprise (ou les inscrits
 * seulement, si l'admin le choisit) ; et le dossier
 * personnel de chaque agent (habilitations, autorisation d'accès aux emprises). Un document peut être « à signer ».
 * Ici : les types et les règles (fonctions pures, testées).
 */

export type CategorieChantier = 'isf' | 'csf' | 'ppsps' | 'pdp' | 'acces' | 'plan' | 'photo' | 'autre';
export type CategoriePerso = 'habilitation' | 'emprise' | 'autre';
export type Categorie = CategorieChantier | CategoriePerso;
export type TypeFichier = 'application/pdf' | 'image/jpeg' | 'image/png';

/** Catégories des documents d'une fiche de chantier, dans l'ordre où elles s'affichent. */
export const CATEGORIES_CHANTIER: { id: CategorieChantier; nom: string; aide: string }[] = [
  { id: 'isf', nom: 'ISF', aide: 'Instructions de sécurité ferroviaire' },
  { id: 'csf', nom: 'CSF', aide: 'Le document de sécurité du chantier auquel renvoient les ISF' },
  { id: 'ppsps', nom: 'PPSPS', aide: 'Plan particulier de sécurité et de protection de la santé' },
  { id: 'pdp', nom: 'Plan de prévention', aide: 'Risques et mesures entre entreprises' },
  { id: 'acces', nom: 'Livret des accès', aide: 'Accès, cheminements, points de rendez-vous' },
  { id: 'plan', nom: 'Plans et situation', aide: 'Plans, schémas, situation géographique' },
  { id: 'photo', nom: 'Photos du chantier', aide: 'Montrées en haut de la fiche ; rien à lire ni à signer' },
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
  /** Déposé par un responsable de chantier depuis son téléphone. */
  par_responsable: boolean;
  /** L'agent doit le signer ; et quand il l'a signé. */
  a_signer: boolean;
  signe_le: string | null;
  /** Pour le responsable du chantier : où en est chaque agent du chantier. */
  suivi?: SuiviAgent[];
  /** Document d'un chantier où je ne suis pas inscrit : je le consulte, sans « J'ai lu » ni signature. */
  consultation?: boolean;
}

/** Une formation nécessaire pour travailler sur le chantier. */
export interface Formation {
  id: string;
  nom: string;
  /** Qui est concerné, niveau, organisme… */
  detail: string | null;
}

/** Noms proposés à la saisie d'une formation (on peut en écrire un autre). */
export const FORMATIONS_PROPOSEES = ['Accueil sécurité du chantier', 'SECUFER', 'TES F', 'TES M', 'TES M « ASP seul »', 'TES C', 'Agent E', 'RSO', 'SST (sauveteur secouriste du travail)', 'Habilitation électrique', 'CACES', 'AIPR'];

export interface SuiviAgent {
  code_id: string;
  lu_le: string | null;
  signe_le: string | null;
}

/** Un agent du chantier, tel que le voit le responsable : et ce que les responsables lui ont envoyé. */
export interface MembreChantier {
  id: string;
  nom: string;
  responsable: boolean;
  documents: DocAgent[];
}

export interface ChantierDocs {
  id: string;
  nom: string;
  ligne: string | null;
  lieu: string | null;
  du: string | null;
  au: string | null;
  /** Je suis responsable de ce chantier : je mets sa fiche à jour. */
  responsable: boolean;
  /** Je suis inscrit à ce chantier (sinon je consulte seulement sa fiche). */
  inscrit: boolean;
  /** Noms des responsables du chantier. */
  responsables: string[];
  formations: Formation[];
  /** Photos du chantier, les plus récentes d'abord : à part des documents (rien à lire ni à signer). */
  photos: DocAgent[];
  documents: DocAgent[];
  /** Les agents du chantier (seulement pour son responsable). */
  membres: MembreChantier[];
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

/** « Signé le 07/12/2026 à 20h41 » (heure du téléphone). */
export const texteSigne = (iso: string) => texteLu(iso).replace(/^Lu/, 'Signé');

/** Un document de chantier que l'agent n'a pas encore marqué « J'ai lu » (ceux à signer comptent à part). */
export const aLire = (d: DocAgent) => d.chantier_id !== null && !d.consultation && !d.a_signer && !d.lu_le;
/** Un document que l'agent doit signer et n'a pas encore signé. */
export const aSigner = (d: DocAgent) => d.a_signer && !d.consultation && !d.signe_le;

/** Pour le responsable : « Signé par 3 sur 5 », « Lu par tous (4) »… et le nombre d'agents qui n'ont pas fini. */
export function texteSuivi(d: DocAgent): { texte: string; reste: number } | null {
  const s = d.suivi;
  if (!s) return null;
  const total = s.length;
  if (!total) return { texte: 'Aucun agent inscrit', reste: 0 };
  const faits = s.filter((x) => (d.a_signer ? x.signe_le : x.lu_le)).length;
  const verbe = d.a_signer ? 'Signé' : 'Lu';
  return { texte: faits === total ? `${verbe} par tous (${total})` : `${verbe} par ${faits} sur ${total}`, reste: total - faits };
}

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
  /** Documents à signer : chantiers où je suis inscrit, et mon dossier. */
  aSigner: number;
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
    aSigner: [...chantiers.flatMap((c) => c.documents), ...perso].filter(aSigner).length,
    aLire: suivi.filter(aLire).length,
    perimesChantier: suivi.filter((d) => niv(d) === 'perime').length,
    perimesPerso: perso.filter((d) => niv(d) === 'perime').length,
    bientotPerso: perso.filter((d) => niv(d) === 'bientot').length,
  };
}

/** Une ligne pour l'accueil : ce qui demande l'attention, ou null. */
export function texteAlertes(a: Alertes): string | null {
  const t: string[] = [];
  if (a.aSigner) t.push(`${a.aSigner} document${a.aSigner > 1 ? 's' : ''} à signer`);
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

export interface EtatChantier {
  /** « Se termine dans » + « 90 jours », avec à droite « Fin du chantier » + la date. */
  avant: string;
  valeur: string;
  quand: string;
  jour: string | null;
  pastille: 'À venir' | 'En cours' | 'Dernière semaine' | 'Terminé';
}

/** Où en est le chantier au jour `aujourdhui`, pour l'encadré de sa fiche ; null sans aucune date. */
export function etatChantier(c: Pick<ChantierDocs, 'du' | 'au'>, aujourdhui: string): EtatChantier | null {
  const dans = (j: string) => Math.round((jourMs(j) - jourMs(aujourdhui)) / 86_400_000);
  const jours = (n: number) => `${n} jour${n > 1 ? 's' : ''}`;
  if (c.du && dans(c.du) > 0) return { avant: 'Commence dans', valeur: jours(dans(c.du)), quand: 'Début du chantier', jour: dateCourte(c.du), pastille: 'À venir' };
  if (c.au) {
    const n = dans(c.au);
    const fin = { quand: 'Fin du chantier', jour: dateCourte(c.au) };
    if (n < 0) return { avant: 'Terminé depuis', valeur: jours(-n), ...fin, pastille: 'Terminé' };
    if (n === 0) return { avant: 'Se termine', valeur: 'aujourd’hui', ...fin, pastille: 'Dernière semaine' };
    return { avant: 'Se termine dans', valeur: jours(n), ...fin, pastille: n <= 7 ? 'Dernière semaine' : 'En cours' };
  }
  if (c.du) return { avant: 'En cours depuis', valeur: jours(1 - dans(c.du)), quand: 'Début du chantier', jour: dateCourte(c.du), pastille: 'En cours' };
  return null;
}

/** Chantiers dans l'ordre de l'écran : ceux que l'agent suit d'abord. */
export function trierChantiers(chantiers: ChantierDocs[], suivis: string[]): ChantierDocs[] {
  return [...chantiers].sort((a, b) => Number(suivis.includes(b.id)) - Number(suivis.includes(a.id)));
}

/** Les fichiers à garder sur le téléphone : documents des chantiers suivis et du dossier personnel. */
export function aGarder(chantiers: ChantierDocs[], perso: DocAgent[], suivis: string[]): DocAgent[] {
  return [...chantiers.filter((c) => suivis.includes(c.id)).flatMap((c) => [...c.photos, ...c.documents]), ...perso];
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
    par_responsable: o.par_responsable === true,
    a_signer: o.a_signer === true,
    signe_le: s(o.signe_le),
    ...(Array.isArray(o.suivi)
      ? {
          suivi: (o.suivi as (Record<string, unknown> | null)[]).flatMap((x) =>
            x && typeof x.code_id === 'string' ? [{ code_id: x.code_id, lu_le: s(x.lu_le), signe_le: s(x.signe_le) }] : [],
          ),
        }
      : {}),
  };
}

/** Lecture d'un chantier reçu du serveur : null s'il est mal formé. */
export function lireChantier(x: unknown): ChantierDocs | null {
  if (!x || typeof x !== 'object') return null;
  const c = x as Record<string, unknown>;
  if (typeof c.id !== 'string' || typeof c.nom !== 'string') return null;
  const s = (v: unknown) => (typeof v === 'string' ? v : null);
  const docs = (v: unknown) => (Array.isArray(v) ? v : []).map(lireDoc).filter((d): d is DocAgent => !!d);
  const membres = (Array.isArray(c.membres) ? (c.membres as (Record<string, unknown> | null)[]) : []).flatMap((m) =>
    m && typeof m.id === 'string' && typeof m.nom === 'string' ? [{ id: m.id, nom: m.nom, responsable: m.responsable === true, documents: docs(m.documents) }] : [],
  );
  const formations = (Array.isArray(c.formations) ? (c.formations as (Record<string, unknown> | null)[]) : []).flatMap((f) =>
    f && typeof f.id === 'string' && typeof f.nom === 'string' ? [{ id: f.id, nom: f.nom, detail: s(f.detail) }] : [],
  );
  // Sans l'indication du serveur (copie gardée d'avant les fiches), c'est un chantier où l'agent est inscrit.
  const inscrit = c.inscrit !== false;
  // Les photos arrivent parmi les documents (serveur), ou déjà à part (copie du téléphone).
  const tous = [...docs(c.documents), ...docs(c.photos)];
  const photos = tous.filter((d) => d.categorie === 'photo' && d.type !== 'application/pdf').sort((a, b) => b.cree_le.localeCompare(a.cree_le));
  const documents = tous.filter((d) => !photos.includes(d));
  return {
    id: c.id,
    nom: c.nom,
    ligne: s(c.ligne),
    lieu: s(c.lieu),
    du: s(c.du),
    au: s(c.au),
    responsable: c.responsable === true,
    inscrit,
    responsables: (Array.isArray(c.responsables) ? c.responsables : []).filter((x): x is string => typeof x === 'string'),
    formations,
    photos: photos.map((d) => ({ ...d, consultation: true })),
    documents: inscrit ? documents : documents.map((d) => ({ ...d, consultation: true })),
    membres,
  };
}
