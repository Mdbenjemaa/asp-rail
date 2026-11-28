/**
 * Progression de révision gardée sur le téléphone, par mission : fiches du mémo ouvertes et cas pratiques faits
 * (vérifiés au moins une fois). Le quiz a la sienne (quizStats).
 */
import { useSyncExternalStore } from 'react';
import { loadPref, savePref } from '../lib/me';
import type { Banque } from './quizStats';

export type Genre = 'memo' | 'cas';
const cle = (g: Genre, b: Banque) => `asp-${g}-vus-${b}`;
const EVT = 'asp-progres';

/** Note une fiche lue ou un cas fait (une seule fois). */
export function marquer(g: Genre, b: Banque, id: string): void {
  const k = cle(g, b);
  const vus = loadPref<string[]>(k, []);
  if (vus.includes(id)) return;
  savePref(k, [...vus, id]);
  window.dispatchEvent(new Event(EVT));
}

const cache = new Map<string, string[]>();
function lire(g: Genre, b: Banque): string[] {
  const k = cle(g, b);
  let v = cache.get(k);
  if (!v) {
    v = loadPref<string[]>(k, []);
    cache.set(k, v);
  }
  return v;
}
function subscribe(cb: () => void) {
  const f = () => {
    cache.clear();
    cb();
  };
  window.addEventListener(EVT, f);
  window.addEventListener('storage', f);
  return () => {
    window.removeEventListener(EVT, f);
    window.removeEventListener('storage', f);
  };
}

/** Combien de ces fiches (ou cas) ont été vus. */
export function useVus(g: Genre, b: Banque, ids: string[]): number {
  const vus = useSyncExternalStore(subscribe, () => lire(g, b));
  return ids.filter((id) => vus.includes(id)).length;
}
