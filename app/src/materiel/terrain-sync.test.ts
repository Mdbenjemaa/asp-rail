import { describe, it, expect } from 'vitest';
import {
  commandeTerrain,
  lireFileTerrain,
  garderFileTerrain,
  rejouerTerrain,
  retirerCommandeTerrain,
  cleTerrain,
  reponseTerrainValide,
} from './terrain-sync';
describe('file matériel nominative', () => {
  const a = commandeTerrain(
    'agent',
    'entreprise',
    'remise',
    { id: 'x', revision: 4 },
    '00000000-0000-4000-8000-000000000001',
  );
  it('conserve la clé et isole les comptes', () => {
    const map = new Map<string, string>();
    const local = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };
    garderFileTerrain(local, 'agent', 'entreprise', [a]);
    expect(lireFileTerrain(local, 'agent', 'entreprise')).toEqual([a]);
    expect(lireFileTerrain(local, 'autre', 'entreprise')).toEqual([]);
    expect(() => garderFileTerrain(local, 'autre', 'entreprise', [a])).toThrow();
  });
  it('ne transmet jamais en changeant de compte', async () => {
    let sent = 0;
    const r = await rejouerTerrain(
      [a],
      'autre',
      'entreprise',
      async () => {
        sent++;
        return { ok: true };
      },
      () => {},
    );
    expect(sent).toBe(0);
    expect(r.conflit).toBe(true);
  });
  it('ne perd pas les actions lorsque le réseau coupe ou le serveur refuse', async () => {
    const b = { ...a, p: { ...a.p, requete_id: 'deux' } };
    let saved: unknown;
    const r = await rejouerTerrain(
      [a, b],
      'agent',
      'entreprise',
      async (c) => (c === a ? { ok: true } : { ok: false, conflit: true, erreur: 'Version obsolète' }),
      (rest) => {
        saved = rest;
      },
    );
    expect(saved).toEqual([b]);
    expect(r.rest).toEqual([b]);
    expect(r.conflit).toBe(true);
    const offline = await rejouerTerrain(
      [b],
      'agent',
      'entreprise',
      async () => {
        throw Error();
      },
      () => {},
    );
    expect(offline.rest).toEqual([b]);
  });
  it('ne supprime pas une nouvelle commande d’un autre onglet lors de l’acquittement', () => {
    const map = new Map<string, string>();
    const local = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };
    const b = { ...a, p: { ...a.p, requete_id: 'nouvelle' } };
    garderFileTerrain(local, 'agent', 'entreprise', [a, b]);
    expect(retirerCommandeTerrain(local, 'agent', 'entreprise', a)).toEqual([b]);
    expect(retirerCommandeTerrain(local, 'agent', 'entreprise', a)).toEqual([b]);
    expect(lireFileTerrain(local, 'agent', 'entreprise')).toEqual([b]);
  });
  it('ne rejoue ni doublons ni commande locale corrompue', () => {
    const key = cleTerrain('agent', 'entreprise');
    const map = new Map([[key, JSON.stringify([a, a])]]);
    const local = { getItem: (k: string) => map.get(k) ?? null };
    expect(() => lireFileTerrain(local, 'agent', 'entreprise')).toThrow();
    map.set(key, JSON.stringify([{ ...a, p: null }]));
    expect(() => lireFileTerrain(local, 'agent', 'entreprise')).toThrow();
  });
  it('conserve la commande si la réponse serveur ne peut pas être persistée', async () => {
    const result = await rejouerTerrain(
      [a],
      'agent',
      'entreprise',
      async () => ({ ok: true }),
      () => {
        throw Error('Quota');
      },
    );
    expect(result.rest).toEqual([a]);
    expect(result.conflit).toBe(true);
  });
  it('ne reconnaît qu’une réponse serveur structurée et un acteur cohérent', () => {
    expect(reponseTerrainValide({ id: 'x', revision: 2, remise_id: null, anomalie_id: null })).toBe(true);
    expect(reponseTerrainValide({ id: 'x', revision: 0 })).toBe(false);
    expect(reponseTerrainValide(null)).toBe(false);
    const forged = { ...a, p: { ...a.p, acteur_attendu: 'autre' } };
    expect(() => garderFileTerrain({ setItem: () => {} }, 'agent', 'entreprise', [forged])).toThrow();
  });
});
