/**
 * Lecture de la fiche « Équipes d'annonce » d'ETF (une page par chantier et par jour ou nuit, faite sous PowerPoint
 * ou Excel) à partir du texte placé et des couleurs de la page.
 *
 * Ce que disent les couleurs (légende de la fiche) :
 * - case foncée, nom en jaune : ASP (avec son téléphone, en jaune aussi) ;
 * - case foncée, nom en blanc : dispatch (pas un ASP) ;
 * - case claire, nom en noir : annonceur ; en rouge : doublon ;
 * - « (VL) » à côté d'un nom : véhicule léger ;
 * - étiquette blanche sur fond noir ou bleu : en-tête d'une colonne (une équipe) ;
 * - sur le fond de la page : RDV, PK et consignes (« PERCHAGE EN PRIORITÉ ») des colonnes en dessous.
 * Une colonne de dispatch est une équipe sans ASP. Une colonne d'annonceurs seuls sous une équipe (« ANGES P95 »
 * sous « DAPR P 95 ») fait partie de cette équipe. Un téléphone sous plusieurs ASP d'une même case est le leur à tous.
 */

export type Rgb = [number, number, number];

/** Un texte de la page : coin haut-gauche (y vers le bas), largeur, hauteur, couleur du texte et du fond. */
export interface Texte {
  s: string;
  x: number;
  y: number;
  l: number;
  h: number;
  c: Rgb;
  f: Rgb;
}

export type Role = 'asp' | 'annonceur' | 'doublon' | 'dispatch';

export interface MembreLu {
  /** Le nom tel qu'écrit sur la fiche (« MARTIN . P »). */
  nom: string;
  role: Role;
  vl: boolean;
  tel: string | null;
  /** Sous-groupe de l'équipe (« ANGES P95 » : colonne sans ASP rattachée à l'équipe au-dessus). */
  groupe?: string | null;
}

export interface EquipeLue {
  nom: string;
  rdv: string | null;
  pk: string | null;
  consignes: string[];
  membres: MembreLu[];
}

export interface FicheLue {
  chantier: string;
  /** AAAA-MM-JJ : le jour, ou le début de la nuit. */
  date: string | null;
  nuit: boolean;
  equipes: EquipeLue[];
}

type CouleurTexte = 'jaune' | 'rouge' | 'blanc' | 'noir' | 'autre';
type CouleurFond = 'page' | 'sombre' | 'etiquette' | 'case' | 'autre';

export function couleurTexte([r, g, b]: Rgb): CouleurTexte {
  if (r > 190 && g > 190 && b < 110) return 'jaune';
  if (r > 180 && g < 100 && b < 100) return 'rouge';
  if (r > 200 && g > 200 && b > 200) return 'blanc';
  if (r < 90 && g < 90 && b < 90) return 'noir';
  return 'autre';
}

export function couleurFond([r, g, b]: Rgb): CouleurFond {
  if (r > 238 && g > 238 && b > 238) return 'page';
  if (r < 45 && g < 45 && b < 45) return 'etiquette';
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  // Bleu vif des en-têtes de colonne (étiquette posée dessus, ou texte blanc direct).
  if (b > 170 && r < 80 && g > 110 && g < 200) return 'etiquette';
  if (lum < 140 && b >= r) return 'sombre';
  if (lum >= 170) return 'case';
  return 'autre';
}

const TEL = /^0\d(?:[ .]?\d\d){4}$/;
const VL = /^\(?\s*VL\s*\)?$/i;
const RDV = /^RDV\s*:?\s*(.+)$/i;
const PK = /^-?\d{1,4}\s*\+\s*\d{3}$/;
const DATE = /^(NUIT|JOUR(?:N[ÉE]E)?)\s+DU\s+(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?:\s+AU\s+(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?)?/i;
const CHANTIER = /^CHANTIER\s+(.+)$/i;

const cx = (t: Texte) => t.x + t.l / 2;
/** « 16 H 00 », « 16H00 », « 6h » → « 16h00 », « 6h00 » ; sinon le texte tel quel. */
export function heure(s: string): string {
  const m = /^(\d{1,2})\s*[hH:]\s*(\d{2})?$/.exec(s.trim());
  return m ? `${Number(m[1])}h${m[2] ?? '00'}` : s.trim();
}
const an = (s: string | undefined) => (s ? (s.length === 2 ? 2000 + Number(s) : Number(s)) : null);
const deux = (n: number) => String(n).padStart(2, '0');

/** « NUIT DU 25/11 AU 26/11/2026 » → début de la nuit ; « JOUR DU 3/12/2026 » → ce jour. */
export function lireDate(s: string, anneeParDefaut = new Date().getFullYear()): { date: string; nuit: boolean } | null {
  const m = DATE.exec(s.trim());
  if (!m) return null;
  const nuit = m[1].toUpperCase() === 'NUIT';
  const fin = an(m[7]);
  let annee = an(m[4]) ?? fin ?? anneeParDefaut;
  // Nuit du 31/12 au 01/01/2027 : la nuit commence l'année d'avant.
  if (!m[4] && fin && m[6] && Number(m[3]) > Number(m[6])) annee = fin - 1;
  return { date: `${annee}-${deux(Number(m[3]))}-${deux(Number(m[2]))}`, nuit };
}

interface Entete {
  textes: Texte[];
  x: number;
  y: number;
}

export function lireFiche(textes: Texte[], anneeParDefaut?: number): FicheLue {
  const propres = textes.filter((t) => t.s.trim()).map((t) => ({ ...t, s: t.s.replace(/\s+/g, ' ').trim() }));
  let chantier = '';
  let date: { date: string; nuit: boolean } | null = null;
  let limite = -Infinity;
  for (const t of propres) {
    const ch = CHANTIER.exec(t.s);
    if (ch && !chantier) chantier = ch[1].trim();
    const d = lireDate(t.s, anneeParDefaut);
    if (d && !date) {
      date = d;
      limite = t.y + t.h;
    }
  }
  // Tout ce qui est au niveau du bandeau de date ou au-dessus (titre, légende, logo) n'est pas le tableau.
  const corps = propres.filter((t) => t.y > limite + 1 && !CHANTIER.test(t.s));

  // En-têtes : texte sur étiquette noire ou bleue ; plusieurs lignes d'une même case ensemble.
  const entetes: Entete[] = [];
  // (Le texte blanc d'une étiquette noire posée dans une case bleue se lit souvent « bleu » : seul le fond compte.)
  for (const t of corps.filter((t) => couleurFond(t.f) === 'etiquette').sort((a, b) => a.y - b.y)) {
    const e = entetes.find((e) => Math.abs(e.x - cx(t)) < 35 && t.y - e.y < 22 && t.y >= e.y);
    if (e) e.textes.push(t);
    else entetes.push({ textes: [t], x: cx(t), y: t.y });
  }
  // Ordre de lecture : rangée par rangée (à quelques points près), de gauche à droite.
  entetes.sort((a, b) => (Math.abs(a.y - b.y) < 12 ? a.x - b.x : a.y - b.y));
  const equipes: EquipeLue[] = entetes.map((e) => ({ nom: e.textes.map((t) => t.s).join(' · '), rdv: null, pk: null, consignes: [], membres: [] }));
  if (!entetes.length) return { chantier, date: date?.date ?? null, nuit: date?.nuit ?? true, equipes: [] };
  const largeur = Math.max(...corps.map((t) => t.x + t.l)) - Math.min(...corps.map((t) => t.x));
  const marge = Math.max(30, largeur * 0.08);

  /** Repli : l'en-tête au-dessus le plus proche en x, puis le plus proche en hauteur. */
  const enteteProche = (t: Texte): number => {
    let best = -1;
    for (let i = 0; i < entetes.length; i++) {
      const e = entetes[i];
      if (e.y >= t.y) continue;
      if (best < 0) {
        best = i;
        continue;
      }
      const b = entetes[best];
      const dx = Math.abs(e.x - cx(t));
      const dxb = Math.abs(b.x - cx(t));
      if (dx < dxb - 8 || (Math.abs(dx - dxb) <= 8 && e.y > b.y)) best = i;
    }
    return best;
  };
  // La colonne d'un texte du tableau : celle de la case juste au-dessus de lui (en-tête ou personne), à l'aplomb.
  // Les cases d'une colonne sont alignées : on descend case par case, sans se laisser tromper par un en-tête voisin.
  const places: { x0: number; x1: number; y: number; i: number }[] = entetes.map((e, i) => ({
    x0: Math.min(...e.textes.map((t) => t.x)),
    x1: Math.max(...e.textes.map((t) => t.x + t.l)),
    y: Math.max(...e.textes.map((t) => t.y)),
    i,
  }));
  const colonnes = new Map<Texte, number>();
  const aplomb = (t: Texte): number => {
    let best: (typeof places)[number] | null = null;
    for (const p of places) {
      if (p.y >= t.y - 1) continue;
      const recouvre = Math.min(p.x1, t.x + t.l) - Math.max(p.x0, t.x);
      if (recouvre < Math.min(p.x1 - p.x0, t.l) * 0.3) continue;
      if (!best || p.y > best.y) best = p;
    }
    return best ? best.i : enteteProche(t);
  };
  for (const t of [...corps].filter((t) => couleurFond(t.f) !== 'page' && couleurFond(t.f) !== 'etiquette').sort((a, b) => a.y - b.y || a.x - b.x)) {
    const i = aplomb(t);
    colonnes.set(t, i);
    if (i >= 0) places.push({ x0: t.x, x1: t.x + t.l, y: t.y, i });
  }
  const colonne = (t: Texte): number => colonnes.get(t) ?? enteteProche(t);

  // Notes au-dessus des en-têtes (fond de la page) : RDV, PK, consignes.
  const notes = corps.filter((t) => couleurFond(t.f) === 'page');
  for (const n of notes) {
    const sous = entetes.map((e, i) => ({ e, i })).filter(({ e }) => e.y > n.y);
    if (!sous.length) continue;
    const rdv = RDV.exec(n.s);
    if (rdv) continue; // plus bas : chaque colonne prend le RDV le plus proche
    const dans = sous.filter(({ e }) => e.x >= n.x - marge && e.x <= n.x + n.l + marge);
    const cibles = dans.length ? dans : [sous.reduce((a, b) => (Math.abs(a.e.x - cx(n)) <= Math.abs(b.e.x - cx(n)) ? a : b))];
    for (const { i } of cibles) {
      if (PK.test(n.s)) equipes[i].pk ??= n.s.replace(/\s+/g, '');
      else equipes[i].consignes.push(n.s);
    }
  }
  const rdvs = notes.filter((n) => RDV.test(n.s));
  entetes.forEach((e, i) => {
    const au_dessus = rdvs.filter((n) => n.y < e.y);
    if (!au_dessus.length) return;
    const n = au_dessus.reduce((a, b) => (Math.abs(cx(a) - e.x) <= Math.abs(cx(b) - e.x) ? a : b));
    equipes[i].rdv = heure(RDV.exec(n.s)![1]);
  });

  // Les personnes, colonne par colonne, de haut en bas.
  const membres = corps
    .filter((t) => couleurFond(t.f) !== 'page' && couleurFond(t.f) !== 'etiquette')
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const parColonne = new Map<number, { t: Texte; m: MembreLu }[]>();
  const enAttente: Texte[] = [];
  for (const t of membres) {
    const i = colonne(t);
    if (i < 0) continue;
    const liste = parColonne.get(i) ?? [];
    parColonne.set(i, liste);
    const ct = couleurTexte(t.c);
    const fond = couleurFond(t.f);
    if (VL.test(t.s)) {
      enAttente.push(t);
      continue;
    }
    if (TEL.test(t.s.replace(/\s+/g, ' '))) {
      // Téléphone : celui des ASP (ou du dispatch) de la case juste au-dessus, à l'aplomb (plusieurs noms : à tous).
      for (let k = liste.length - 1; k >= 0; k--) {
        const x = liste[k];
        if ((x.m.role !== 'asp' && x.m.role !== 'dispatch') || x.m.tel) break;
        if (Math.abs(cx(x.t) - cx(t)) < 40) x.m.tel = t.s;
      }
      continue;
    }
    // « NOM . P (VL) » d'un seul tenant.
    const vlColle = /\s*\(VL\)\s*$/i.test(t.s);
    if (vlColle) t.s = t.s.replace(/\s*\(VL\)\s*$/i, '');
    let role: Role | null = null;
    if (fond === 'sombre') role = ct === 'jaune' ? 'asp' : ct === 'blanc' ? 'dispatch' : null;
    else role = ct === 'rouge' ? 'doublon' : ct === 'noir' ? 'annonceur' : ct === 'jaune' ? 'asp' : null;
    if (!role) continue;
    liste.push({ t, m: { nom: t.s, role, vl: vlColle, tel: null } });
  }
  // « (VL) » : la personne écrite juste avant, sur la même ligne.
  for (const v of enAttente) {
    const i = colonne(v);
    const voisin = (parColonne.get(i) ?? [])
      .filter((x) => Math.abs(x.t.y - v.y) < Math.max(3, v.h * 0.6) && x.t.x < v.x)
      .sort((a, b) => b.t.x - a.t.x)[0];
    if (voisin) voisin.m.vl = true;
  }
  for (const [i, liste] of parColonne) equipes[i].membres = liste.map((x) => x.m);

  // Une colonne d'annonceurs seuls (« ANGES P95 ») sous une équipe de la même colonne : un groupe de cette équipe.
  const meneur = (e: EquipeLue) => e.membres.some((m) => m.role === 'asp' || m.role === 'dispatch');
  const rattachees = new Set<number>();
  entetes.forEach((e, i) => {
    if (!equipes[i].membres.length || meneur(equipes[i])) return;
    let haut = -1;
    entetes.forEach((o, k) => {
      if (k === i || o.y >= e.y || Math.abs(o.x - e.x) > 40 || !meneur(equipes[k]) || rattachees.has(k)) return;
      if (haut < 0 || o.y > entetes[haut].y) haut = k;
    });
    if (haut < 0) return;
    for (const m of equipes[i].membres) equipes[haut].membres.push({ ...m, groupe: equipes[i].nom });
    rattachees.add(i);
  });
  return { chantier, date: date?.date ?? null, nuit: date?.nuit ?? true, equipes: equipes.filter((e, i) => e.membres.length && !rattachees.has(i)) };
}
