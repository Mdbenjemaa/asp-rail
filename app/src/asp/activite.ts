/** Activité du jour : annonce (ASP, TES M), passage à niveau (agent PN, TES F), AP LAM / AP S9 ou RSO. Gardée sur le téléphone. */
import { useSyncExternalStore } from 'react';

export type Activite = 'asp' | 'pn' | 'lam' | 'rso';
const KEY = 'asp-activite';
const EVT = 'asp-activite';

function lire(): Activite {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'pn' || v === 'lam' || v === 'rso' ? v : 'asp';
  } catch {
    return 'asp';
  }
}

function choisirActivite(a: Activite) {
  try {
    localStorage.setItem(KEY, a);
  } catch {
    /* stockage indisponible */
  }
  window.dispatchEvent(new Event(EVT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener('storage', cb);
  };
}

export function useActivite(): Activite {
  return useSyncExternalStore(subscribe, lire);
}

/**
 * Mission ouverte depuis l'accueil général. Pas gardée : à chaque ouverture de l'appli, on repart de l'accueil
 * général et on choisit sa mission du jour.
 */
let ouverte = false;
const abonnesMission = new Set<() => void>();
const prevenir = () => abonnesMission.forEach((f) => f());

/** Ouvre une mission (annonce, agent PN, AP LAM / S9) : elle devient aussi l'activité du jour. */
export function ouvrirMission(a: Activite) {
  choisirActivite(a);
  if (ouverte) return;
  ouverte = true;
  prevenir();
}

/** Revient à l'accueil général. */
export function fermerMission() {
  if (!ouverte) return;
  ouverte = false;
  prevenir();
}

export function useMissionOuverte(): boolean {
  return useSyncExternalStore(
    (cb) => {
      abonnesMission.add(cb);
      return () => abonnesMission.delete(cb);
    },
    () => ouverte,
  );
}

/**
 * Mission du jour en un toucher : si une seule mission est en cours aujourd'hui (ouverte ou en poste, touchée depuis
 * moins de 18 heures pour les nuits), l'appli s'ouvre directement sur elle ; la flèche en haut ramène au choix.
 */
export function missionAOuvrir(enCours: Record<Activite, { niveau: string; date: string; maj: number } | null>, aujourdhui: string, now: number): Activite | null {
  const actives = (Object.keys(enCours) as Activite[]).filter((a) => {
    const e = enCours[a];
    return !!e && (e.niveau === 'attente' || e.niveau === 'en-place') && (e.date === aujourdhui || now - e.maj < 18 * 3600_000);
  });
  return actives.length === 1 ? actives[0] : null;
}
