export type CommandeTerrain = {
  action: string;
  p: Record<string, unknown> & { entreprise_id: string; requete_id: string; acteur_attendu: string };
  uid: string;
};
export type ReponseTerrain = {
  id: string;
  revision: number;
  remise_id: string | null;
  anomalie_id: string | null;
};
export function reponseTerrainValide(v: unknown): v is ReponseTerrain {
  if (!v || typeof v !== 'object') return false;
  const r = v as Partial<ReponseTerrain>;
  return (
    typeof r.id === 'string' &&
    r.id.length > 0 &&
    Number.isInteger(r.revision) &&
    Number(r.revision) > 0 &&
    (r.remise_id === null || typeof r.remise_id === 'string') &&
    (r.anomalie_id === null || typeof r.anomalie_id === 'string')
  );
}
export type ResultatRejeu = { ok: boolean; erreur?: string; conflit?: boolean };

type StockageTerrain = Pick<Storage, 'getItem' | 'setItem'>;

export const cleTerrain = (uid: string, e: string) => 'asp-materiel-commandes-v1:' + uid + ':' + e;

export function commandeTerrain(
  uid: string,
  e: string,
  action: string,
  p: Record<string, unknown>,
  id = crypto.randomUUID(),
): CommandeTerrain {
  if (!uid || !e || !id || !action) throw new Error('Compte, entreprise et commande requis');
  return { uid, action, p: { ...p, entreprise_id: e, requete_id: id, acteur_attendu: uid } };
}

function commandeValide(c: unknown, uid: string, e: string): c is CommandeTerrain {
  if (!c || typeof c !== 'object') return false;
  const item = c as Partial<CommandeTerrain>;
  return (
    item.uid === uid &&
    typeof item.action === 'string' &&
    item.action.length > 0 &&
    !!item.p &&
    typeof item.p === 'object' &&
    !Array.isArray(item.p) &&
    item.p.entreprise_id === e &&
    item.p.acteur_attendu === uid &&
    typeof item.p.requete_id === 'string' &&
    item.p.requete_id.length > 0
  );
}

export function lireFileTerrain(
  storage: Pick<Storage, 'getItem'>,
  uid: string,
  e: string,
): CommandeTerrain[] {
  const raw = storage.getItem(cleTerrain(uid, e));
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (
    !Array.isArray(parsed) ||
    parsed.some((c) => !commandeValide(c, uid, e)) ||
    new Set(parsed.map((c) => c.p.requete_id)).size !== parsed.length
  ) {
    throw new Error('File locale invalide. Ne pas la rejouer.');
  }
  return parsed;
}

export function garderFileTerrain(
  storage: Pick<Storage, 'setItem'>,
  uid: string,
  e: string,
  file: CommandeTerrain[],
) {
  if (file.some((c) => !commandeValide(c, uid, e))) throw new Error('Compte ou entreprise incorrect');
  storage.setItem(cleTerrain(uid, e), JSON.stringify(file));
}

// Un autre onglet peut avoir ajouté une commande après le départ de cette requête.
// Ne jamais remplacer la file par la copie devenue obsolète du rejeu.
export function retirerCommandeTerrain(storage: StockageTerrain, uid: string, e: string, c: CommandeTerrain) {
  if (!commandeValide(c, uid, e)) throw new Error('Compte ou entreprise incorrect');
  const current = lireFileTerrain(storage, uid, e);
  const match = current.find((x) => x.p.requete_id === c.p.requete_id);
  if (!match) return current;
  if (JSON.stringify(match) !== JSON.stringify(c))
    throw new Error('Commande locale modifiée : recharge avant de poursuivre.');
  const next = current.filter((x) => x.p.requete_id !== c.p.requete_id);
  garderFileTerrain(storage, uid, e, next);
  return next;
}

// Les mutations locales issues de deux onglets sont sérialisées si Web Locks est disponible.
// Sans ce support, la suppression par clé conserve les commandes distinctes au lieu d'écraser la file.
export async function avecVerrouTerrain<T>(uid: string, e: string, action: () => T): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (locks) return locks.request(cleTerrain(uid, e), { mode: 'exclusive' }, () => action());
  return action();
}

export async function rejouerTerrain(
  file: CommandeTerrain[],
  uid: string,
  e: string,
  send: (c: CommandeTerrain) => Promise<ResultatRejeu>,
  ack: (rest: CommandeTerrain[], c: CommandeTerrain) => void | Promise<void>,
) {
  let rest = [...file];
  for (const c of file) {
    if (!commandeValide(c, uid, e)) return { rest, erreur: 'Compte ou entreprise incorrect', conflit: true };
    let result: ResultatRejeu;
    try {
      result = await send(c);
    } catch {
      return { rest, erreur: 'Connexion indisponible', conflit: false };
    }
    if (!result.ok) return { rest, erreur: result.erreur ?? 'Rejeu interrompu', conflit: !!result.conflit };
    // La persistance doit avoir réussi avant de déclarer la commande acquittée.
    try {
      await ack(rest.slice(1), c);
    } catch {
      return { rest, erreur: 'Confirmation reçue ; stockage local à vérifier avant rejeu.', conflit: true };
    }
    rest = rest.slice(1);
  }
  return { rest, erreur: '', conflit: false };
}
