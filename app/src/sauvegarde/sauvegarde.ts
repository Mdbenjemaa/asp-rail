/**
 * Sauvegarde des missions en cours : chaque chantier, mission PN, mission LAM, mission RSO ou poste pas encore clôturé est copié
 * sur le serveur, lié au code d'accès, pour ne rien perdre si le téléphone casse. La copie est retirée à la clôture
 * (le dossier part alors à l'entreprise) ou quand la mission est supprimée. Sur un nouveau téléphone, avec le même
 * code, l'accueil propose de les récupérer. Rien en mode démo.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { appareilId, estDemo, loadAccess } from '../access/gate';
import { normaliser, titreChantier, type Chantier } from '../asp/chantier';
import { chantierParId, enregistrer, useTousLesChantiers } from '../asp/store';
import { enregistrerPoste, posteParId, titrePoste, useTousLesPostes, type Poste } from '../chaine/poste';
import { enregistrerMissionLam, missionLamParId, titreMissionLam, useToutesMissionsLam, type MissionLam } from '../lam/mission';
import { loadPref, savePref } from '../lib/me';
import { magasin } from '../lib/magasin';
import { SB_KEY, SB_URL } from '../lib/server';
import { enregistrerMission, missionParId, titreMission, useToutesMissions, type Mission } from '../pn/mission';
import { enregistrerMissionRso, missionRsoParId, titreMissionRso, useToutesMissionsRso, type MissionRso } from '../rso/mission';

export type TypeSauvegarde = 'asp' | 'pn' | 'lam' | 'rso' | 'chaine';
interface Element {
  id: string;
  updated: number;
  brouillon?: boolean;
  cloture?: unknown;
}

const ENVOYE = 'asp-sauvegarde-envoye';
/** Attente après une modification avant d'envoyer (on regroupe les touchers). */
const ATTENTE_MS = 15_000;

/** Ce qu'il faut envoyer (nouveau ou modifié) et retirer (clôturé ou supprimé), d'après ce qui a déjà été envoyé. */
export function aSauvegarder(listes: Record<TypeSauvegarde, Element[]>, envoye: Record<string, number>) {
  const envoyer: { type: TypeSauvegarde; el: Element }[] = [];
  const enCours = new Set<string>();
  for (const type of Object.keys(listes) as TypeSauvegarde[]) {
    for (const el of listes[type]) {
      if (el.cloture || el.brouillon) continue;
      const k = `${type}:${el.id}`;
      enCours.add(k);
      if (envoye[k] !== el.updated) envoyer.push({ type, el });
    }
  }
  const retirer = Object.keys(envoye).filter((k) => !enCours.has(k));
  // Les plus récents d'abord (le serveur en garde 30 par code).
  envoyer.sort((a, b) => b.el.updated - a.el.updated);
  return { envoyer, retirer };
}

export interface EtatSauvegarde {
  /** Missions en cours sauvegardées. */
  nb: number;
  derniere: number | null;
  erreur: string | null;
  /** Le serveur n'offre pas la sauvegarde : rien à afficher. */
  indisponible?: boolean;
}
const etat = magasin<EtatSauvegarde>(() => {
  const e = loadPref<Record<string, number>>(ENVOYE, {});
  return { nb: Object.keys(e).length, derniere: null, erreur: null };
});
export const useEtatSauvegarde = () => useSyncExternalStore(etat.abonner, etat.get);

async function rpc<T>(nom: string, corps: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SB_URL}/rest/v1/rpc/${nom}`, {
    method: 'POST',
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
    signal: AbortSignal.timeout(20_000),
  });
  // 404 : la fonction n'existe pas (encore) sur le serveur ; la sauvegarde est alors indisponible, sans alarmer l'agent.
  if (res.status === 404) throw new Error('indisponible');
  if (!res.ok) throw new Error(`Serveur indisponible (${res.status})`);
  return (await res.json()) as T;
}

const titre = (type: TypeSauvegarde, el: Element) =>
  type === 'asp' ? titreChantier(el as Chantier) : type === 'pn' ? titreMission(el as Mission) : type === 'lam' ? titreMissionLam(el as MissionLam) : type === 'rso' ? titreMissionRso(el as MissionRso) : titrePoste(el as Poste);

let enVol = false;
async function synchroniser(listes: Record<TypeSauvegarde, Element[]>) {
  const code = loadAccess()?.code;
  if (enVol || !code || estDemo() || !navigator.onLine) return;
  enVol = true;
  const envoye = { ...loadPref<Record<string, number>>(ENVOYE, {}) };
  const { envoyer, retirer } = aSauvegarder(listes, envoye);
  let erreur: string | null = null;
  let indisponible = false;
  try {
    for (const k of retirer) {
      const [type, ...ref] = k.split(':');
      const r = await rpc<{ ok: boolean }>('asp_retirer_sauvegarde', { p_code: code, p_type: type, p_ref: ref.join(':') });
      if (r.ok) delete envoye[k];
    }
    for (const { type, el } of envoyer) {
      const r = await rpc<{ ok: boolean; raison?: string }>('asp_sauvegarder', {
        p_code: code,
        p_appareil: appareilId(),
        p_type: type,
        p_ref: el.id,
        p_titre: titre(type, el),
        p_donnees: el,
      });
      if (r.ok) envoye[`${type}:${el.id}`] = el.updated;
      else if (r.raison === 'plein') erreur = 'Trop de missions en cours : clôture celles qui sont finies pour qu’elles soient toutes sauvegardées.';
      else if (r.raison !== 'demo') erreur = 'Une mission n’a pas pu être sauvegardée.';
    }
  } catch (e) {
    if (e instanceof Error && e.message === 'indisponible') indisponible = true;
    else erreur = 'Sauvegarde en attente du réseau.';
  } finally {
    enVol = false;
  }
  savePref(ENVOYE, envoye);
  if (indisponible) return etat.set({ ...etat.get(), erreur: null, indisponible: true });
  etat.set({ nb: Object.keys(envoye).length, derniere: erreur ? etat.get().derniere : Date.now(), erreur });
}

/** Appli ouverte : sauvegarde ce qui change, quelques secondes après, et au retour du réseau. */
export function useSauvegarde() {
  const chantiers = useTousLesChantiers();
  const pn = useToutesMissions();
  const lam = useToutesMissionsLam();
  const rso = useToutesMissionsRso();
  const postes = useTousLesPostes();
  useEffect(() => {
    const listes = { asp: chantiers, pn, lam, rso, chaine: postes };
    const t = setTimeout(() => void synchroniser(listes), ATTENTE_MS);
    const enLigne = () => void synchroniser(listes);
    window.addEventListener('online', enLigne);
    return () => {
      clearTimeout(t);
      window.removeEventListener('online', enLigne);
    };
  }, [chantiers, pn, lam, rso, postes]);
}

export interface Sauvegarde {
  type: TypeSauvegarde;
  ref: string;
  titre: string;
  maj: number;
  donnees: Element;
}

const surCeTelephone = (s: Sauvegarde) =>
  s.type === 'asp' ? !!chantierParId(s.ref) : s.type === 'pn' ? !!missionParId(s.ref) : s.type === 'lam' ? !!missionLamParId(s.ref) : s.type === 'rso' ? !!missionRsoParId(s.ref) : !!posteParId(s.ref);

/** Les missions sauvegardées pour ce code qui ne sont pas sur ce téléphone (nouveau téléphone, appli réinstallée). */
export async function aRecuperer(): Promise<Sauvegarde[]> {
  const code = loadAccess()?.code;
  if (!code || estDemo()) return [];
  const r = await rpc<{ ok: boolean; sauvegardes?: { type: TypeSauvegarde; ref: string; titre: string; maj: string; donnees: Element }[] }>('asp_mes_sauvegardes', { p_code: code });
  if (!r.ok) return [];
  return (r.sauvegardes ?? [])
    .map((s) => ({ type: s.type, ref: s.ref, titre: s.titre, maj: Date.parse(s.maj) || 0, donnees: s.donnees }))
    .filter((s) => s.donnees && typeof s.donnees === 'object' && s.donnees.id === s.ref && !surCeTelephone(s));
}

/** Remet les missions sauvegardées sur ce téléphone. */
export function recuperer(list: Sauvegarde[]): number {
  let n = 0;
  for (const s of list) {
    if (surCeTelephone(s)) continue;
    const d = s.donnees;
    if (s.type === 'asp') enregistrer(normaliser(d as Chantier));
    else if (s.type === 'pn') enregistrerMission(d as Mission);
    else if (s.type === 'lam') enregistrerMissionLam(d as MissionLam);
    else if (s.type === 'rso') enregistrerMissionRso(d as MissionRso);
    else enregistrerPoste(d as Poste);
    n += 1;
  }
  return n;
}
