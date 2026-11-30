/** Petits outils communs aux onglets de l'espace administrateur. */
import { formatCode, lienCode } from '../access/gate';
import { formatSession, lienSession } from '../partage/session';
import type { Code, Niveau, SessionAdmin } from './donnees';

export const quand = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' à');
export const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
export const jourHeure = (iso: string, now: number) => {
  const d = new Date(iso);
  const auj = new Date(now);
  return d.toDateString() === auj.toDateString() ? heure(iso) : d.toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
};
export const telLien = (x: string) => `tel:${x.replace(/[^0-9+]/g, '')}`;

/** Partage d'un texte (WhatsApp, SMS, mail…) ; sinon copie. */
export async function partagerTexte(title: string, text: string, onMsg: (m: string) => void) {
  try {
    if (navigator.share) {
      await navigator.share({ title, text });
      return;
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(text);
    onMsg('Message copié : colle-le dans WhatsApp, un SMS ou un mail.');
  } catch {
    onMsg(text);
  }
}

export const partagerCode = (c: Code, onMsg: (m: string) => void) =>
  partagerTexte(
    'Code ASP Rail',
    `Ton code d’accès ASP Rail : ${formatCode(c.code)}${c.expire_le ? `\nValable jusqu’au ${quand(c.expire_le)}.` : ''}\nOuvre ce lien sur ton téléphone, le code se remplit tout seul :\n${lienCode(c.code)}`,
    onMsg,
  );

export const envoyerChantier = (s: SessionAdmin, onMsg: (m: string) => void) =>
  partagerTexte(
    'Chantier partagé ASP Rail',
    `Chantier partagé « ${s.nom} » sur ASP Rail : code ${formatSession(s.code)} (jusqu’au ${quand(s.expire_le)}).\nOuvre ce lien sur ton téléphone pour le rejoindre :\n${lienSession(s.code)}`,
    onMsg,
  );

/** Initiales pour la pastille d'un agent. */
export const initiales = (nom: string) =>
  nom
    .split(/[\s.-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((m) => m[0]!.toUpperCase())
    .join('') || '?';

/** Couleur d'état : en poste (vert), mission ouverte (orange), sur le chantier ou en ligne (bleu), sinon gris. */
export type Teinte = 'vert' | 'orange' | 'bleu' | 'gris' | 'rouge';
export const TEINTE_NIVEAU: Record<Niveau, Teinte> = { 'en-place': 'vert', attente: 'orange', aucune: 'bleu', fini: 'gris' };
