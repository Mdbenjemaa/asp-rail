import { useEffect, useState } from 'react';

/**
 * Attente du GPS : dit depuis combien de temps, et quoi faire quand ça dure (rester à découvert, vérifier la
 * localisation). Le compte avance d'une seconde à la fois, à l'arrêt quand l'écran est caché.
 */
export function AttenteGps({ court = false }: { court?: boolean }) {
  const [s, setS] = useState(0);
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') setS((x) => x + 1);
    }, 1000);
    return () => clearInterval(id);
  }, []);
  if (s < 10) return <>Recherche du GPS…</>;
  if (s < 30) return <>Recherche du GPS depuis {s} s…</>;
  const duree = s >= 60 ? `${Math.floor(s / 60)} min` : `${s} s`;
  return court ? <>Pas de GPS depuis {duree}</> : <>Pas de GPS depuis {duree} : mets-toi à découvert et vérifie que la localisation est activée</>;
}
