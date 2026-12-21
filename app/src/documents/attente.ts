import { exigerProprietaire } from '../access/proprietaire';
import { loadPref } from '../lib/me';

/** Les anciennes files communes restent intactes, sans déduction de leur auteur. */
export type EnAttente = { id: string; t: string; png?: string };
const cle = (auteur: string) => 'asp-docs-attente-v2:' + auteur;
const action = (x: EnAttente) => (x.png === undefined ? 'lu:' : 'signature:') + x.id;
export const enAttente = (auteur: string) => loadPref<Record<string, EnAttente>>(cle(auteur), {});

export function retenir(auteur: string, x: EnAttente) {
  exigerProprietaire(auteur);
  const attente = enAttente(auteur);
  const k = action(x);
  if (attente[k]) throw new Error('Cet envoi est déjà en attente.');
  // Une signature ne peut être confirmée si le stockage est plein.
  localStorage.setItem(cle(auteur), JSON.stringify({ ...attente, [k]: x }));
}

export function acquitter(auteur: string, x: EnAttente) {
  const attente = enAttente(auteur);
  const k = action(x);
  if (attente[k]?.t !== x.t || attente[k].png !== x.png) return;
  delete attente[k];
  localStorage.setItem(cle(auteur), JSON.stringify(attente));
}
