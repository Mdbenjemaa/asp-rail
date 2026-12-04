/**
 * Fiches CADA (calcul de distance d'annonce), comme la fiche papier : l'ASP la remplit d'après le calcul de son
 * chantier et l'envoie à chaque annonceur de son équipe d'annonce ; l'annonceur la lit et la signe sur son propre
 * téléphone ; l'admin de l'entreprise les voit toutes. Une fiche par annonceur, numérotée à la suite par le serveur.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { estDemo, loadAccess } from '../access/gate';
import type { Chantier } from '../asp/chantier';
import type { Resultat } from '../asp/rules';
import { demoRpc } from '../demo/serveur';
import { loadPref, savePref } from '../lib/me';
import { magasin } from '../lib/magasin';
import { SB_KEY, SB_URL } from '../lib/server';

/** Une colonne de la fiche : un côté-sens et ses voies, avec le calcul. */
export interface ColonneCada {
  cote_sens: string;
  voies: string;
  /** Délai de dégagement (s). */
  degagement: number;
  /** Marge de sécurité (s). */
  marge: number;
  /** Délai d'annonce (s) = dégagement + marge. */
  delai: number;
  /** Vitesse maxi (km/h). */
  vitesse: number;
  /** Distance d'annonce (m). */
  distance: number;
}

export interface FicheCada {
  id: string;
  numero: number;
  equipe_id: string | null;
  membre_id: string | null;
  /** Date du poste (AAAA-MM-JJ). */
  date: string;
  heure: string | null;
  chantier: string;
  ligne_de: string | null;
  ligne_a: string | null;
  colonnes: ColonneCada[];
  asp_nom: string;
  asp_signature: string;
  annonceur_nom: string;
  annonceur_signature: string | null;
  signe_le: string | null;
  cree_le: string;
}

/** « Ligne de Paris-Lyon à Marseille-St-Charles » → de « Paris-Lyon » à « Marseille-St-Charles ». */
export function ligneDeA(nom: string | null): { de: string; a: string } {
  const t = (nom ?? '').replace(/^\s*(ligne|raccordement)\s+(de|d['’]|du|des)\s*/i, '').trim();
  const i = t.search(/\s+(à|au|aux)\s+/i);
  if (i < 0) return { de: t, a: '' };
  return { de: t.slice(0, i).trim(), a: t.slice(i).replace(/^\s+(à|au|aux)\s+/i, '').trim() };
}

/**
 * Les colonnes de la fiche d'après le calcul du chantier : une par côté-sens et vitesse (voies regroupées).
 * Le côté-sens proposé : la gare vers laquelle vont les circulations (à vérifier par l'ASP). La marge écrite
 * complète le délai retenu (au-delà de 160 km/h, le délai d'annonce est d'au moins 10 s).
 */
export function colonnesCada(c: Pick<Chantier, 'ligneNom'>, r: Resultat): ColonneCada[] {
  const dd = r.dd.retenu ?? 0;
  const { de, a } = ligneDeA(c.ligneNom);
  const cote = (sens: 'croissant' | 'decroissant') => (sens === 'croissant' ? a || 'Sens croissant' : de || 'Sens décroissant');
  const out: (ColonneCada & { cle: string })[] = [];
  for (const v of r.voies) {
    if (!(v.distance > 0) || !(v.vitesse > 0) || !(v.da > 0)) continue;
    const cle = `${v.sens}|${v.vitesse}|${v.da}|${v.distance}`;
    const deja = out.find((x) => x.cle === cle);
    if (deja) {
      if (!deja.voies.split(', ').includes(v.voie)) deja.voies = `${deja.voies}, ${v.voie}`;
      continue;
    }
    out.push({ cle, cote_sens: cote(v.sens), voies: v.voie, degagement: dd, marge: Math.max(0, v.da - dd), delai: v.da, vitesse: v.vitesse, distance: v.distance });
  }
  return out.map(({ cle: _cle, ...x }) => x);
}

/** Ce qui manque ou ne tient pas dans une colonne, sinon null. */
export function erreurColonne(c: ColonneCada): string | null {
  if (!c.voies.trim()) return 'Indique la ou les voies.';
  if (!(c.vitesse > 0)) return 'Indique la vitesse maxi.';
  if (!(c.delai > 0)) return 'Délai d’annonce manquant.';
  if (c.delai !== c.degagement + c.marge) return 'Le délai d’annonce doit être dégagement + marge.';
  if (c.distance < (c.vitesse * c.delai) / 3.6 - 0.5) return 'Distance plus courte que le calcul : vérifie la vitesse et le délai.';
  return null;
}

/** « 03/12/26 » comme sur la fiche papier. */
export function dateCourte(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y.slice(2)}`;
}

/* ---------- Serveur ---------- */

async function rpc<T>(nom: string, corps: Record<string, unknown>): Promise<T> {
  if (estDemo()) return (await demoRpc(nom, corps)) as T;
  const res = await fetch(`${SB_URL}/rest/v1/rpc/${nom}`, {
    method: 'POST',
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Serveur indisponible (${res.status})`);
  return (await res.json()) as T;
}

const REFUS: Record<string, string> = {
  acces: 'Tu n’es pas l’ASP de cette équipe.',
  demo: 'En démo, rien n’est envoyé.',
  donnees: 'Fiche incomplète : vérifie les cases.',
  destinataire: 'Un des agents choisis n’est plus dans l’équipe ou n’a pas de code d’accès.',
  deja: 'Cette fiche est déjà signée.',
};
const refus = (r: { raison?: string }) => REFUS[r.raison ?? ''] ?? 'Le serveur a refusé.';

const CACHE = 'asp-cada-v1';
interface Etat {
  envoyees: FicheCada[];
  recues: FicheCada[];
  lu: number | null;
  erreur: string | null;
}
const etat = magasin<Etat>(() => ({ ...loadPref<{ envoyees: FicheCada[]; recues: FicheCada[]; lu: number | null }>(CACHE, { envoyees: [], recues: [], lu: null }), erreur: null }));
export const useEtatCada = () => useSyncExternalStore(etat.abonner, etat.get);

const jour = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

let enVol: Promise<void> | null = null;
/** Relit mes fiches (envoyées et reçues) des 14 derniers jours et des 2 prochains. */
export function rafraichirCada(): Promise<void> {
  const code = loadAccess()?.code;
  if (!code || (!estDemo() && !navigator.onLine)) return Promise.resolve();
  const now = Date.now();
  enVol ??= rpc<{ ok: boolean; envoyees?: FicheCada[]; recues?: FicheCada[] }>('asp_cada_mes_fiches', {
    p_code: code,
    p_du: jour(now - 14 * 86_400_000),
    p_au: jour(now + 2 * 86_400_000),
  })
    .then((r) => {
      if (!r.ok) return;
      const v = { envoyees: r.envoyees ?? [], recues: r.recues ?? [], lu: Date.now() };
      savePref(CACHE, v);
      etat.set({ ...v, erreur: null });
    })
    .catch(() => etat.set({ ...etat.get(), erreur: 'Fiches CADA : dernière mise à jour impossible.' }))
    .finally(() => {
      enVol = null;
    });
  return enVol;
}

/** Mes fiches, relues quand un écran les montre (au plus une fois par minute), puis toutes les 2 minutes. */
export function useCada(): Etat {
  const e = useEtatCada();
  // Des fiches envoyées attendent leur signature : on regarde plus souvent (toutes les 20 s).
  const attente = e.envoyees.some((f) => !f.signe_le);
  useEffect(() => {
    if (!e.lu || Date.now() - e.lu > 60_000) void rafraichirCada();
    const t = setInterval(() => void rafraichirCada(), attente ? 20_000 : 120_000);
    return () => clearInterval(t);
  }, [e.lu, attente]);
  return e;
}

/** Fiches reçues pas encore signées. */
export const aSignerCada = (e: Pick<Etat, 'recues'>) => e.recues.filter((f) => !f.signe_le);

export interface EnvoiCada {
  chantier: string;
  heure: string;
  ligne_de: string;
  ligne_a: string;
  colonnes: ColonneCada[];
  asp_signature: string;
}

/** L'ASP envoie la fiche à des membres de son équipe : une fiche chacun. Renvoie les numéros, ou un message d'erreur. */
export async function envoyerCada(equipe: string, fiche: EnvoiCada, membres: string[]): Promise<{ fiches: { numero: number; annonceur: string }[] } | { erreur: string }> {
  const code = loadAccess()?.code;
  if (!code) return { erreur: 'Code d’accès introuvable.' };
  try {
    const r = await rpc<{ ok: boolean; raison?: string; fiches?: { numero: number; annonceur: string }[] }>('asp_cada_envoyer', {
      p_code: code,
      p_equipe: equipe,
      p_fiche: fiche,
      p_membres: membres,
    });
    if (!r.ok) return { erreur: refus(r) };
    await rafraichirCada();
    return { fiches: r.fiches ?? [] };
  } catch {
    return { erreur: 'Pas de réseau : la fiche n’est pas partie. Réessaie quand le téléphone capte.' };
  }
}

/** L'annonceur signe sa fiche. Renvoie un message d'erreur, ou null si c'est fait. */
export async function signerCada(id: string, signature: string): Promise<string | null> {
  const code = loadAccess()?.code;
  if (!code) return 'Code d’accès introuvable.';
  try {
    const r = await rpc<{ ok: boolean; raison?: string }>('asp_cada_signer', { p_code: code, p_id: id, p_signature: signature });
    if (!r.ok) return refus(r);
    await rafraichirCada();
    return null;
  } catch {
    return 'Pas de réseau : la signature n’est pas partie. Réessaie quand le téléphone capte.';
  }
}

/** Oublie la copie du téléphone (fin du mode démo, tests). */
export function oublierCada() {
  savePref(CACHE, { envoyees: [], recues: [], lu: null });
  etat.set({ envoyees: [], recues: [], lu: null, erreur: null });
}
