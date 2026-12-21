import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAccess, saveAccess } from '../access/gate';
import { proprietaireActuel } from '../access/proprietaire';
import type { DocAgent } from './documents';
import { enAttente } from './attente';
import { changerDossierAgent, noterDocument, rafraichirDocuments } from './stock';

const societe = 'aaaaaaaa-0000-0000-0000-000000000001';
const a = societe + '/aaaaaaaa-0000-0000-0000-000000000002';
const b = societe + '/bbbbbbbb-0000-0000-0000-000000000002';
const doc = { id: 'meme-document', chantier_id: 'meme-chantier' } as DocAgent;
const png = 'data:image/png;base64,QUJD';
const fichiers = new Map<string, string>();
const recus: Record<string, string>[] = [];
function ouvrir(proprietaire?: string, code = 'TESTAAAA') {
  saveAccess({ code, nom: 'Même nom', verifie: Date.now(), proprietaire });
  changerDossierAgent();
}

describe('Attribution des opérations documentaires hors connexion', () => {
  beforeEach(() => {
    fichiers.clear();
    recus.length = 0;
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => fichiers.get(k) ?? null,
      setItem: (k: string, v: string) => fichiers.set(k, v),
      removeItem: (k: string) => fichiers.delete(k),
    });
    vi.stubGlobal('navigator', { onLine: false });
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (!url.endsWith('asp_docs')) recus.push(JSON.parse(String(init.body)));
      return Response.json({ ok: true, chantiers: [], perso: [] });
    }));
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it.each([b, a.replace(societe, 'bbbbbbbb-0000-0000-0000-000000000001')])('suspend la file de A chez %s puis la reprend une fois', async (autre) => {
    ouvrir(a);
    noterDocument(doc, a, png);
    noterDocument({ ...doc, id: 'lecture' }, a);
    clearAccess();
    ouvrir(autre, 'TESTBBBB');
    vi.stubGlobal('navigator', { onLine: true });
    await rafraichirDocuments();
    expect(recus).toEqual([]);
    expect(Object.keys(enAttente(a))).toHaveLength(2);
    expect(() => noterDocument(doc, a, png)).toThrow();
    ouvrir(a);
    await Promise.all([rafraichirDocuments(), rafraichirDocuments()]);
    await rafraichirDocuments();
    expect(recus).toEqual([
      { p_doc: doc.id, p_code: 'TESTAAAA', p_proprietaire: a, p_signature: png },
      { p_doc: 'lecture', p_code: 'TESTAAAA', p_proprietaire: a },
    ]);
    expect(enAttente(a)).toEqual({});
  });

  it('conserve les deux signatures du même document et ne retire que celle acquittée', async () => {
    ouvrir(a);
    noterDocument(doc, a, png);
    ouvrir(b, 'TESTBBBB');
    noterDocument(doc, b, png + 'B');
    vi.stubGlobal('navigator', { onLine: true });
    await rafraichirDocuments();
    expect(recus).toEqual([{ p_doc: doc.id, p_code: 'TESTBBBB', p_proprietaire: b, p_signature: png + 'B' }]);
    expect(Object.values(enAttente(a))[0].png).toBe(png);
    expect(enAttente(b)).toEqual({});
  });

  it('aucune reprise implicite des anciens envois sans auteur', async () => {
    localStorage.setItem('asp-docs-signes-attente', JSON.stringify({ doc: { png } }));
    localStorage.setItem('asp-docs-lus-attente', JSON.stringify({ doc: 'hier' }));
    ouvrir();
    expect(proprietaireActuel()).toBeNull();
    expect(() => noterDocument(doc, null, png)).toThrow();
    ouvrir(b, 'TESTBBBB');
    vi.stubGlobal('navigator', { onLine: true });
    await rafraichirDocuments();
    expect(recus).toEqual([]);
    expect(fichiers.get('asp-docs-signes-attente')).toContain(png);
    expect(fichiers.get('asp-docs-lus-attente')).toContain('hier');
  });

  it('ne confirme pas une signature en cas de quota local épuisé', () => {
    ouvrir(a);
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw Error('quota'); });
    expect(() => noterDocument(doc, a, png)).toThrow('quota');
    expect(enAttente(a)).toEqual({});
  });

  it('une réponse tardive de A ne relance pas le deuxième envoi sous B', async () => {
    ouvrir(a);
    noterDocument(doc, a, png);
    noterDocument({ ...doc, id: 'lecture' }, a);
    let liberer!: (r: Response) => void;
    const enVol = new Promise<Response>((resolve) => { liberer = resolve; });
    vi.mocked(fetch).mockImplementationOnce(() => enVol);
    vi.stubGlobal('navigator', { onLine: true });
    const reprise = rafraichirDocuments();
    ouvrir(b, 'TESTBBBB');
    liberer(Response.json({ ok: true }));
    await Promise.all([reprise, rafraichirDocuments()]);
    expect(recus).toEqual([]);
    expect(Object.keys(enAttente(a))).toEqual(['lu:lecture']);
  });
});
