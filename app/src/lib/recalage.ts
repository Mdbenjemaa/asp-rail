/**
 * Recalage du PK sur un panneau PK du terrain.
 *
 * Les données ouvertes ne donnent le PK exact qu'à certains repères (PN, gares, ponts, passerelles…) ; entre eux,
 * l'appli estime le PK le long du tracé et peut se tromper de quelques centaines de mètres. Devant un panneau PK,
 * l'agent tape le PK lu : l'écart mesuré corrige les PK autour de ce point, sur ce téléphone seulement.
 *
 * La correction vaut l'écart au panneau et retombe à zéro au repère exact le plus proche de chaque côté (PN, gare,
 * pont…), au plus à 2 km. Entre deux panneaux proches (moins de 5 km, sans repère exact entre eux), elle passe
 * de l'un à l'autre en ligne droite.
 *
 * Deux échelles de PK :
 * - « appli » : le PK des données (géométrie des lignes) ;
 * - « terrain » : le PK corrigé, celui des panneaux, affiché partout.
 */
import type { LonLat } from './geo';

export interface Recalage {
  id: string;
  /** Code de la ligne. */
  code: string;
  /** PK lu sur le panneau (km). */
  pkPanneau: number;
  /** PK estimé par l'appli au même endroit, avant correction (km). */
  pkAppli: number;
  /** Repère exact le plus proche de chaque côté (PK appli), à moins de 2 km ; null : aucun. */
  avant: number | null;
  apres: number | null;
  lonlat: LonLat;
  /** Précision du GPS au moment du recalage (m). */
  precision: number;
  le: number;
  /** Version des données de l'appli au moment du recalage : une autre version a d'autres PK estimés. */
  version: string | null;
}

/** Portée de la correction de part et d'autre du panneau, sans repère exact plus proche (km). */
export const PORTEE_KM = 2;
/** Deux panneaux à moins de 5 km l'un de l'autre, sans repère exact entre eux : on passe de l'un à l'autre. */
const LIEN_KM = 5;
/** Au-delà de 1 km d'écart, ce n'est plus une erreur d'estimation : mauvaise ligne ou PK mal tapé. */
export const ECART_MAX_KM = 1;
/** Un nouveau panneau à moins de 150 m d'un ancien le remplace. */
const REMPLACE_KM = 0.15;
/** Un repère exact à moins de 50 m du panneau ne borne pas la correction (il est au même endroit). */
const REPERE_MIN_KM = 0.05;
/** Types de points dont le PK est officiel (SNCF Réseau) : l'appli y a le PK exact. */
export const REPERES_EXACTS = new Set(['pn', 'gare', 'pont', 'passerelle', 'souterrain', 'traversee']);

const CLE = 'asp-recalages-v1';
const CLE_VERSION = 'asp-data-version';

let liste: Recalage[] | null = null;
let revision = 0;
const abonnes = new Set<() => void>();

function lire(): Recalage[] {
  if (liste) return liste;
  try {
    const brut = JSON.parse(localStorage.getItem(CLE) ?? '[]') as unknown;
    liste = Array.isArray(brut) ? (brut as Recalage[]).filter((r) => r && typeof r.code === 'string' && Number.isFinite(r.pkPanneau) && Number.isFinite(r.pkAppli)) : [];
  } catch {
    liste = [];
  }
  return liste;
}

function ecrire(l: Recalage[]) {
  liste = l;
  revision++;
  noeudsCache.clear();
  try {
    localStorage.setItem(CLE, JSON.stringify(l));
  } catch {
    /* stockage plein ou indisponible : la correction vaut jusqu'à la fermeture */
  }
  for (const f of abonnes) f();
}

function versionDonnees(): string | null {
  try {
    return localStorage.getItem(CLE_VERSION);
  } catch {
    return null;
  }
}

/** Un recalage fait sur d'anciennes données ne s'applique plus (les PK estimés ont pu changer). */
export function estPerime(r: Recalage, version = versionDonnees()): boolean {
  return !!version && !!r.version && r.version !== version;
}

/** Tous les recalages du téléphone, les plus récents d'abord. */
export function recalages(): Recalage[] {
  return [...lire()].sort((a, b) => b.le - a.le);
}

/** Change à chaque ajout ou suppression (pour refaire les calculs qui en dépendent). */
export const revisionRecalages = () => revision;

export function abonnerRecalages(f: () => void): () => void {
  abonnes.add(f);
  return () => abonnes.delete(f);
}

/** Écart au panneau (km, PK terrain − PK appli), ou un message si le recalage n'a pas de sens. */
export function verifierRecalage(pkAppli: number, pkPanneau: number | null, precision: number): { ecart: number } | { erreur: string } {
  if (pkPanneau === null || !Number.isFinite(pkPanneau)) return { erreur: 'Tape le PK écrit sur le panneau.' };
  const ecart = pkPanneau - pkAppli;
  if (Math.abs(ecart) > ECART_MAX_KM) return { erreur: 'Plus de 1 km d’écart : vérifie la ligne et le PK tapé.' };
  if (precision > 50) return { erreur: `GPS trop imprécis (± ${Math.round(precision)} m) : attends quelques secondes, téléphone vers le ciel.` };
  return { ecart };
}

/** « en avance de 200 m » / « en retard de 50 m » : l'appli par rapport au panneau (écart = panneau − appli, km). */
export function texteEcart(ecartKm: number): string {
  const m = Math.round(Math.abs(ecartKm) * 1000);
  if (m === 0) return 'déjà juste';
  return `${ecartKm < 0 ? 'en avance' : 'en retard'} de ${m} m`;
}

/**
 * Repère exact le plus proche de chaque côté du PK, à moins de 2 km (PK officiels des PN, gares, ponts…).
 * Un repère trop proche pour l'écart mesuré (moins de deux fois l'écart) est ignoré : les PK reculeraient entre lui
 * et le panneau (repère mal placé dans les données, ou panneau mal lu).
 */
export function reperesAutour(points: { pk: number; type: string }[], pkAppli: number, ecart = 0): { avant: number | null; apres: number | null } {
  let avant: number | null = null;
  let apres: number | null = null;
  const min = Math.max(REPERE_MIN_KM, 2 * Math.abs(ecart));
  for (const p of points) {
    if (!REPERES_EXACTS.has(p.type) || !Number.isFinite(p.pk)) continue;
    const d = p.pk - pkAppli;
    if (Math.abs(d) < min || Math.abs(d) > PORTEE_KM) continue;
    if (d < 0 && (avant === null || p.pk > avant)) avant = p.pk;
    if (d > 0 && (apres === null || p.pk < apres)) apres = p.pk;
  }
  return { avant, apres };
}

export function ajouterRecalage(r: Omit<Recalage, 'id' | 'le' | 'version'> & { le?: number }): Recalage {
  const nouveau: Recalage = {
    ...r,
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    le: r.le ?? Date.now(),
    version: versionDonnees(),
  };
  // Remplacés : un panneau trop proche, ou en contradiction avec le nouveau (les PK reculeraient entre les deux).
  const ecart = r.pkPanneau - r.pkAppli;
  const garde = lire().filter((o) => {
    if (o.code !== r.code) return true;
    const dx = Math.abs(o.pkAppli - r.pkAppli);
    return dx >= REMPLACE_KM && Math.abs(o.pkPanneau - o.pkAppli - ecart) <= dx / 2;
  });
  ecrire([...garde, nouveau]);
  return nouveau;
}

export function supprimerRecalage(id: string) {
  ecrire(lire().filter((r) => r.id !== id));
}

export function effacerRecalages(code?: string) {
  ecrire(code ? lire().filter((r) => r.code !== code) : []);
}

// ---------- Correction ----------

type Noeud = [number, number];
const noeudsCache = new Map<string, Noeud[]>();

/** Points de passage de la correction sur une ligne : [PK appli, écart en km], triés. */
function noeuds(code: string): Noeud[] {
  const version = versionDonnees();
  const cle = `${code}|${version ?? ''}`;
  const hit = noeudsCache.get(cle);
  if (hit) return hit;
  const rs = lire().filter((r) => r.code === code && !estPerime(r, version));
  const out = new Map<number, number>();
  for (const r of rs) out.set(r.pkAppli, r.pkPanneau - r.pkAppli);
  for (const r of rs) {
    for (const sens of [-1, 1] as const) {
      const repere = sens < 0 ? r.avant : r.apres;
      let voisin = Infinity;
      for (const o of rs) {
        const d = (o.pkAppli - r.pkAppli) * sens;
        if (d > 0 && d < voisin) voisin = d;
      }
      const x = repere !== null && Math.abs(repere - r.pkAppli) < voisin ? repere : voisin <= LIEN_KM ? null : r.pkAppli + sens * PORTEE_KM;
      if (x !== null && !out.has(x)) out.set(x, 0);
    }
  }
  const liste = [...out.entries()].sort((a, b) => a[0] - b[0]);
  noeudsCache.set(cle, liste);
  return liste;
}

/** Écart à ajouter au PK appli (km) ; 0 loin de tout recalage. */
export function correction(code: string, pkAppli: number): number {
  const n = noeuds(code);
  // Les points extrêmes sont toujours des zéros (repère exact ou fin de portée) : hors d'eux, pas de correction.
  if (n.length < 2 || pkAppli <= n[0][0] || pkAppli >= n[n.length - 1][0]) return 0;
  let lo = 0;
  let hi = n.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (n[m][0] <= pkAppli) lo = m;
    else hi = m;
  }
  const [x0, e0] = n[lo];
  const [x1, e1] = n[hi];
  return x1 > x0 ? e0 + ((e1 - e0) * (pkAppli - x0)) / (x1 - x0) : e0;
}

/** PK appli → PK terrain (celui des panneaux). */
export function versTerrain(code: string, pkAppli: number): number {
  return pkAppli + correction(code, pkAppli);
}

/** PK terrain → PK appli (pour placer un PK tapé sur la géométrie des lignes). */
export function versAppli(code: string, pkTerrain: number): number {
  if (noeuds(code).length === 0) return pkTerrain;
  let x = pkTerrain;
  for (let i = 0; i < 8; i++) x = pkTerrain - correction(code, x);
  return x;
}

/** Tronçons de ligne où les PK sont corrigés : [début, fin] en PK appli, un par groupe de panneaux. */
export function zonesRecalees(): { code: string; lo: number; hi: number }[] {
  const out: { code: string; lo: number; hi: number }[] = [];
  for (const code of new Set(lire().map((r) => r.code))) {
    let debut: number | null = null;
    let vu = false;
    for (const [x, e] of noeuds(code)) {
      if (debut === null || (e === 0 && !vu)) {
        debut = x;
        vu = false;
      } else if (e !== 0) vu = true;
      else {
        out.push({ code, lo: debut, hi: x });
        debut = x;
        vu = false;
      }
    }
  }
  return out;
}

/** Y a-t-il des recalages en vigueur sur cette ligne ? */
export function ligneRecalee(code: string): boolean {
  return noeuds(code).length > 0;
}

/** Ce PK est-il corrigé par un recalage ? */
export function estRecale(code: string, pkAppli: number): boolean {
  return Math.abs(correction(code, pkAppli)) >= 0.0005;
}

/** Pour les tests : oublie la liste gardée en mémoire. */
export function _reinitialiserRecalages() {
  liste = null;
  noeudsCache.clear();
  revision++;
}
