import { PREVIEW } from '../lib/env';
import { decide, loadAccess, type StoredAccess } from './gate';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Deux UUID fournis ensemble par la vérification du code. Jamais de code d'accès dans les clés. */
export function proprietaireDe(a: StoredAccess | null): string | null {
  if (PREVIEW) return 'apercu';
  if (!a || !decide(a, Date.now()).open) return null;
  if (a.demo) return 'demo';
  const ids = a.proprietaire?.split('/') ?? [];
  return a.proprietaire && ids.length === 2 && ids.every((id) => uuid.test(id)) ? a.proprietaire : null;
}

export const proprietaireActuel = () => proprietaireDe(loadAccess());

export function exigerProprietaire(attendu: string | null) {
  if (!attendu || attendu !== proprietaireActuel()) {
    throw new Error('Identité à confirmer. Reconnecte-toi avec ton code avant de continuer.');
  }
  return attendu;
}
