/**
 * Rapprocher les noms de la fiche équipes (« MARTIN . P », « BEN SALAH.K », « LE GALL ») des noms complets du
 * planning ETF (« MARTIN Paul ») et des codes d'accès (« Paul MARTIN »).
 */

const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Clé de comparaison : majuscules sans accents, mots séparés par une espace. */
export const cle = (s: string) =>
  sansAccents(s)
    .toUpperCase()
    .replace(/[^A-Z]+/g, ' ')
    .trim();

/** « MARTIN . PA » → nom MARTIN, initiales PA ; « LE GALL » → nom LE GALL, sans initiale. */
export function decouper(nomFiche: string): { nom: string; initiales: string } {
  const m = /^(.*?)\s*\.\s*([A-Za-zÀ-ÿ]{1,3})\s*$/.exec(nomFiche.trim());
  return m ? { nom: cle(m[1]), initiales: cle(m[2]).replace(/ /g, '') } : { nom: cle(nomFiche), initiales: '' };
}

/** Le nom de la fiche désigne-t-il cette personne (« NOM Prénom » ou « Prénom NOM ») ? */
export function correspond(nomFiche: string, complet: string): boolean {
  const { nom, initiales } = decouper(nomFiche);
  if (!nom) return false;
  const mots = cle(complet).split(' ').filter(Boolean);
  const n = nom.split(' ');
  for (let i = 0; i + n.length <= mots.length; i++) {
    if (!n.every((w, k) => mots[i + k] === w)) continue;
    const reste = [...mots.slice(0, i), ...mots.slice(i + n.length)];
    if (!initiales) return true;
    if (!reste.length) return false;
    return reste.join('').startsWith(initiales) || reste.map((w) => w[0]).join('').startsWith(initiales);
  }
  return false;
}

/** Le seul candidat dont le nom correspond ; null si aucun ou plusieurs. */
export function trouver<T>(nomFiche: string, candidats: T[], nomDe: (c: T) => string): T | null {
  const ok = candidats.filter((c) => correspond(nomFiche, nomDe(c)));
  return ok.length === 1 ? ok[0] : null;
}
