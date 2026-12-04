/**
 * Aperçu des PDF avant de les partager ou de les enregistrer. Chaque PDF créé par l'appli (fiches, comptes rendus,
 * journaux, dossiers, fiches CADA, archives de l'admin) s'affiche d'abord en grand ; l'agent choisit ensuite de
 * l'envoyer ou de l'enregistrer, ou ferme sans rien faire.
 */
import { useSyncExternalStore } from 'react';

/** Ce que l'agent a fait du PDF après l'aperçu. */
export type FinApercu = 'partage' | 'telecharge' | 'annule';

export interface DemandeApercu {
  file: File;
  titre: string;
  /** Appelé une fois : ce que l'agent a fait du PDF. */
  fin: (e: FinApercu) => void;
}

let courante: DemandeApercu | null = null;
let monte = 0;
const abonnes = new Set<() => void>();
const prevenir = () => abonnes.forEach((f) => f());

export const abonnerApercu = (f: () => void) => {
  abonnes.add(f);
  return () => abonnes.delete(f);
};
export const useApercu = () => useSyncExternalStore(abonnerApercu, () => courante);

/** L'écran d'aperçu est-il là pour s'afficher ? (Sinon : envoi direct, comme avant.) */
export const apercuDisponible = () => monte > 0;
export function apercuMonte(): () => void {
  monte++;
  return () => {
    monte--;
  };
}

/** Montre le PDF ; se termine quand l'agent l'a partagé, enregistré, ou a fermé l'aperçu. */
export function demanderApercu(file: File, titre: string): Promise<FinApercu> {
  courante?.fin('annule');
  return new Promise((resolve) => {
    const d: DemandeApercu = {
      file,
      titre,
      fin: (e) => {
        if (courante === d) {
          courante = null;
          prevenir();
        }
        resolve(e);
      },
    };
    courante = d;
    prevenir();
  });
}
