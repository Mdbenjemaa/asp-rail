/**
 * Matériel remis à l'agent : véhicules (immatriculation, modèle, kilomètres, carte carburant) et équipements (numéro),
 * attribués par l'administrateur de l'entreprise. L'agent les voit dans chaque mission, même sans réseau (copie gardée
 * sur le téléphone), confirme en signant qu'il les a reçus puis rendus, et voit venir les dates de contrôle ou de
 * péremption.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { estDemo, loadAccess } from '../access/gate';
import { demoRpc } from '../demo/serveur';
import { loadPref, savePref } from '../lib/me';
import { magasin } from '../lib/magasin';
import { SB_KEY, SB_URL } from '../lib/server';

export type Metier = 'tous' | 'asp' | 'chaine' | 'pn' | 'lam' | 'rso';
export type Genre = 'equipement' | 'vehicule';

export interface Materiel {
  id: string;
  genre: Genre;
  /** Ce que c'est, en clair : « Radio », « Pétards », « Voiture ». */
  nom: string;
  /** Numéro de série ou d'inventaire ; immatriculation pour un véhicule. */
  numero: string;
  metier: Metier;
  modele: string;
  km_remise: number | null;
  carte_carburant: string;
  etat_remise: 'neuf' | 'bon' | 'abime';
  /** AAAA-MM-JJ */
  remis_le: string;
  retour_prevu: string | null;
  /** Date de contrôle ou de péremption (AAAA-MM-JJ). */
  echeance: string | null;
  echeance_quoi: string;
  note: string;
  remise_par: string;
  remise_sign_admin: string | null;
  /** Reçu et signé par l'agent (ISO). */
  recu_le: string | null;
  remise_sign_agent: string | null;
  rendu_le: string | null;
  etat_retour: 'bon' | 'abime' | 'perdu' | null;
  km_retour: number | null;
  retour_par: string;
  retour_sign_admin: string | null;
  retour_confirme_le: string | null;
  retour_sign_agent: string | null;
  cree_le: string;
  maj: string;
}

export const NOM_METIER: Record<Metier, string> = { tous: 'Tous les métiers', asp: 'Annonce (ASP)', chaine: 'Dans la chaîne', pn: 'Agent PN', lam: 'AP LAM / S9', rso: 'RSO' };
export const NOM_ETAT: Record<string, string> = { neuf: 'Neuf', bon: 'Bon état', abime: 'Abîmé', perdu: 'Perdu' };
/** Une échéance est « proche » à moins de 30 jours. */
export const JOURS_RAPPEL = 30;

const jour = 86_400_000;
const debutJour = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
/** « 2026-12-24 » → minuit, heure du téléphone. */
export const dateLocale = (iso: string) => {
  const [a, m, j] = iso.slice(0, 10).split('-').map(Number);
  return new Date(a, m - 1, j).getTime();
};
export const fmtDate = (iso: string | null | undefined) => (iso ? new Date(dateLocale(iso)).toLocaleDateString('fr-FR') : '');

/** Où en est l'échéance : dépassée, proche (moins de 30 jours) ou lointaine ; null s'il n'y en a pas ou si c'est rendu. */
export function echeanceDe(m: Pick<Materiel, 'echeance' | 'rendu_le'>, now: number): { niveau: 'depassee' | 'proche' | 'ok'; jours: number } | null {
  if (!m.echeance || m.rendu_le) return null;
  const jours = Math.round((dateLocale(m.echeance) - debutJour(now)) / jour);
  return { niveau: jours < 0 ? 'depassee' : jours <= JOURS_RAPPEL ? 'proche' : 'ok', jours };
}

/** Retour prévu passé et pas encore rendu. */
export const retourEnRetard = (m: Pick<Materiel, 'retour_prevu' | 'rendu_le'>, now: number) => !!m.retour_prevu && !m.rendu_le && dateLocale(m.retour_prevu) < debutJour(now);

/** Ce que l'agent a encore (pas rendu). */
export const chezLAgent = (m: Materiel) => !m.rendu_le;

/** Ce que l'agent doit signer : réception, ou retour enregistré par l'administrateur. */
export const aSigner = (m: Pick<Materiel, 'recu_le' | 'rendu_le' | 'retour_confirme_le'>): 'remise' | 'retour' | null => (!m.recu_le ? 'remise' : m.rendu_le && !m.retour_confirme_le ? 'retour' : null);

/** Le matériel d'un métier (et celui pour tous les métiers). */
export const pourMetier = (l: Materiel[], metier: Metier) => l.filter((m) => m.metier === 'tous' || metier === 'tous' || m.metier === metier);

/** « Voiture · AB-123-CD · Renault Kangoo » */
export function libelle(m: Pick<Materiel, 'genre' | 'nom' | 'numero' | 'modele'>): string {
  return [m.nom, m.numero, m.genre === 'vehicule' ? m.modele : ''].filter(Boolean).join(' · ');
}

/** Échéance en clair : « Péremption dans 12 jours », « Contrôle dépassé depuis 3 jours ». */
export function texteEcheance(m: Pick<Materiel, 'echeance' | 'echeance_quoi' | 'rendu_le'>, now: number): string | null {
  const e = echeanceDe(m, now);
  if (!e) return null;
  const quoi = m.echeance_quoi.trim() || 'Échéance';
  if (e.niveau === 'depassee') return `${quoi} : dépassée depuis ${-e.jours} jour${-e.jours > 1 ? 's' : ''}`;
  if (e.jours === 0) return `${quoi} : aujourd’hui`;
  return `${quoi} : ${e.niveau === 'proche' ? `dans ${e.jours} jour${e.jours > 1 ? 's' : ''}` : `le ${fmtDate(m.echeance)}`}`;
}

/** Heure du téléphone (pour les échéances affichées). */
export const maintenant = () => Date.now();

/* ---------- Lecture et confirmation, avec copie sur le téléphone ---------- */

const CACHE = 'asp-materiel-v1';
interface Etat {
  liste: Materiel[];
  /** Dernière lecture réussie sur le serveur (ms). */
  lu: number | null;
  erreur: string | null;
}
const etat = magasin<Etat>(() => ({ ...loadPref<{ liste: Materiel[]; lu: number | null }>(CACHE, { liste: [], lu: null }), erreur: null }));
export const useEtatMateriel = () => useSyncExternalStore(etat.abonner, etat.get);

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

function garder(liste: Materiel[]) {
  const lu = Date.now();
  savePref(CACHE, { liste, lu });
  etat.set({ liste, lu, erreur: null });
}

let enVol: Promise<void> | null = null;
/** Relit le matériel de l'agent sur le serveur (une lecture à la fois). */
export function rafraichirMateriel(): Promise<void> {
  const code = loadAccess()?.code;
  if (!code || !navigator.onLine) return Promise.resolve();
  enVol ??= rpc<{ ok: boolean; materiel?: Materiel[] }>('asp_mon_materiel', { p_code: code })
    .then((r) => {
      if (r.ok) garder(r.materiel ?? []);
    })
    .catch(() => etat.set({ ...etat.get(), erreur: 'Matériel : dernière mise à jour impossible, voici la copie du téléphone.' }))
    .finally(() => {
      enVol = null;
    });
  return enVol;
}

/** Le matériel, relu au plus toutes les 2 minutes quand un écran l'affiche. */
export function useMateriel(): Etat {
  const e = useEtatMateriel();
  useEffect(() => {
    if (!e.lu || Date.now() - e.lu > 120_000) void rafraichirMateriel();
    const t = setInterval(() => void rafraichirMateriel(), 300_000);
    return () => clearInterval(t);
  }, [e.lu]);
  return e;
}

const RAISON: Record<string, string> = {
  acces: 'Code d’accès refusé.',
  deja: 'Déjà confirmé.',
  donnees: 'Signature manquante ou illisible.',
  demo: 'Mode démo : rien n’est envoyé.',
};

/** L'agent confirme, en signant, la réception ou le retour. Renvoie un message d'erreur, ou null si c'est fait. */
export async function confirmerMateriel(id: string, etape: 'remise' | 'retour', signature: string): Promise<string | null> {
  const code = loadAccess()?.code;
  if (!code) return RAISON.acces;
  try {
    const r = await rpc<{ ok: boolean; raison?: string; materiel?: Materiel }>('asp_confirmer_materiel', { p_code: code, p_id: id, p_etape: etape, p_signature: signature });
    if (!r.ok || !r.materiel) return RAISON[r.raison ?? ''] ?? 'Confirmation refusée par le serveur.';
    const m = r.materiel;
    garder(etat.get().liste.map((x) => (x.id === m.id ? m : x)));
    return null;
  } catch {
    return 'Pas de réseau : la confirmation n’est pas partie. Réessaie quand le téléphone capte.';
  }
}

/** Pour les tests : vide la copie du téléphone. */
export function oublierMateriel() {
  savePref(CACHE, { liste: [], lu: null });
  etat.set({ liste: [], lu: null, erreur: null });
}
