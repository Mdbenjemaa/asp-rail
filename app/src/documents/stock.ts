/**
 * Documents de l'agent, côté téléphone : la liste (lue sur le serveur, gardée pour les moments sans réseau), les
 * chantiers qu'il suit (leurs documents sont téléchargés et gardés sur le téléphone, et leurs nouveautés comptent dans
 * les alertes), les fichiers eux-mêmes (IndexedDB), « J'ai lu » et les signatures (envoyés dès que le réseau
 * revient) et son dossier personnel (dépôt d'une photo ou d'un PDF, retrait de ce qu'il a déposé). Le responsable d'un
 * chantier y partage des documents, ou en envoie un dans le dossier d'un agent du chantier.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { estDemo, loadAccess } from '../access/gate';
import { demoDocs, fichierDemo } from '../demo/documents';
import { loadPref, savePref } from '../lib/me';
import { magasin } from '../lib/magasin';
import { reduirePhoto } from '../lib/photos';
import { SB_KEY, SB_URL } from '../lib/server';
import { aGarder, alertes, jourLocal, lireChantier, lireDoc, texteAlertes, type Categorie, type CategoriePerso, type ChantierDocs, type DocAgent, type Formation, type TypeFichier } from './documents';

const CACHE = 'asp-documents-v1';
const SUIVIS = 'asp-docs-suivis';
const LUS_EN_ATTENTE = 'asp-docs-lus-attente';
const SIGNES_EN_ATTENTE = 'asp-docs-signes-attente';

interface Liste {
  chantiers: ChantierDocs[];
  perso: DocAgent[];
  /** Dernière lecture sur le serveur (ms), ou null. */
  lu: number | null;
  /** Code d'accès de cette copie : un autre agent sur le même téléphone ne voit pas le dossier du précédent. */
  code?: string;
}
const VIDE: Liste = { chantiers: [], perso: [], lu: null };
function copie(): Liste {
  const l = loadPref<Liste>(CACHE, VIDE);
  // Relue comme une réponse du serveur : une copie d'une version d'avant n'a pas tous les champs.
  return l.code && l.code === loadAccess()?.code ? { ...l, ...lireListe(l) } : VIDE;
}
export interface EtatDocs extends Liste {
  erreur: string | null;
  chargement: boolean;
  /** Documents dont le fichier est sur le téléphone. */
  gardes: string[];
}

const etat = magasin<EtatDocs>(() => ({ ...copie(), erreur: null, chargement: false, gardes: [] }));
export const useDocuments = () => useSyncExternalStore(etat.abonner, etat.get);
const maj = (p: Partial<EtatDocs>) => etat.set({ ...etat.get(), ...p });

const suivis = magasin<string[]>(() => loadPref<string[]>(SUIVIS, []));
export const useSuivis = () => useSyncExternalStore(suivis.abonner, suivis.get);
export const suit = (id: string) => suivis.get().includes(id);
/** Suivre un chantier : ses documents sont gardés sur le téléphone et ses nouveautés signalées. */
export function suivre(id: string, oui: boolean) {
  const l = suivis.get().filter((x) => x !== id);
  if (oui) l.push(id);
  savePref(SUIVIS, l);
  suivis.set(l);
  void synchroniserFichiers();
}

/* ---------- Serveur ---------- */

async function rpc<T>(nom: string, corps: Record<string, unknown>): Promise<T> {
  if (estDemo()) return (await demoDocs(nom, corps)) as T;
  const res = await fetch(`${SB_URL}/rest/v1/rpc/${nom}`, {
    method: 'POST',
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Serveur indisponible (${res.status})`);
  return (await res.json()) as T;
}

async function fonction<T>(corps: Record<string, unknown>, delai = 30_000): Promise<T> {
  const res = await fetch(`${SB_URL}/functions/v1/asp-documents`, {
    method: 'POST',
    headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
    signal: AbortSignal.timeout(delai),
  });
  if (res.status >= 500) throw new Error(`Serveur indisponible (${res.status})`);
  return (await res.json()) as T;
}

function lireListe(r: { chantiers?: unknown; perso?: unknown }): Omit<Liste, 'lu'> {
  const chantiers = (Array.isArray(r.chantiers) ? r.chantiers : []).map(lireChantier).filter((c): c is ChantierDocs => !!c);
  const perso = (Array.isArray(r.perso) ? r.perso : []).map(lireDoc).filter((d): d is DocAgent => !!d);
  return { chantiers, perso };
}

let enVol: Promise<void> | null = null;
/** Relit la liste (une lecture à la fois), envoie les « J'ai lu » en attente, puis met à jour les fichiers gardés. */
export function rafraichirDocuments(): Promise<void> {
  const code = loadAccess()?.code;
  if (!code || (!estDemo() && !navigator.onLine)) return Promise.resolve();
  enVol ??= (async () => {
    maj({ chargement: true });
    try {
      await envoyerLusEnAttente(code);
      await envoyerSignesEnAttente(code);
      const r = await rpc<{ ok: boolean; raison?: string; chantiers?: unknown; perso?: unknown }>('asp_docs', { p_code: code });
      if (!r.ok) {
        maj({ erreur: r.raison === 'acces' ? 'Code d’accès refusé : documents non mis à jour.' : 'Documents : mise à jour impossible.' });
        return;
      }
      const l: Liste = { ...lireListe(r), lu: Date.now(), code };
      // Un « J'ai lu » ou une signature pas encore partis restent affichés.
      const attente = loadPref<Record<string, string>>(LUS_EN_ATTENTE, {});
      const signes = loadPref<Record<string, { t: string }>>(SIGNES_EN_ATTENTE, {});
      const garde = (d: DocAgent): DocAgent => ({
        ...d,
        lu_le: d.lu_le ?? attente[d.id] ?? (d.chantier_id ? signes[d.id]?.t : undefined) ?? null,
        signe_le: d.signe_le ?? signes[d.id]?.t ?? null,
      });
      for (const c of l.chantiers) c.documents = c.documents.map(garde);
      l.perso = l.perso.map(garde);
      savePref(CACHE, l);
      maj({ ...l, erreur: null });
    } catch {
      maj({ erreur: 'Documents : pas de réseau, voici la copie du téléphone.' });
    } finally {
      maj({ chargement: false });
    }
    await synchroniserFichiers();
  })().finally(() => {
    enVol = null;
  });
  return enVol;
}

/* ---------- « J'ai lu » ---------- */

function majDoc(id: string, f: (d: DocAgent) => DocAgent) {
  const e = etat.get();
  const chantiers = e.chantiers.map((c) => ({ ...c, documents: c.documents.map((d) => (d.id === id ? f(d) : d)) }));
  const perso = e.perso.map((d) => (d.id === id ? f(d) : d));
  savePref(CACHE, { chantiers, perso, lu: e.lu, code: e.code });
  maj({ chantiers, perso });
}

/** Marque un document de chantier comme lu ; sans réseau, l'envoi attend la prochaine mise à jour. */
export async function marquerLu(doc: DocAgent): Promise<void> {
  const code = loadAccess()?.code;
  if (!code || doc.lu_le) return;
  const t = new Date().toISOString();
  majDoc(doc.id, (d) => ({ ...d, lu_le: t }));
  const attente = { ...loadPref<Record<string, string>>(LUS_EN_ATTENTE, {}), [doc.id]: t };
  savePref(LUS_EN_ATTENTE, attente);
  await envoyerLusEnAttente(code).catch(() => undefined);
}

async function envoyerLusEnAttente(code: string) {
  const attente = loadPref<Record<string, string>>(LUS_EN_ATTENTE, {});
  for (const id of Object.keys(attente)) {
    const r = await rpc<{ ok: boolean; raison?: string; lu_le?: string }>('asp_doc_lu', { p_code: code, p_doc: id });
    // Envoyé, ou refusé pour de bon (document retiré) : on ne le garde plus en attente.
    if (r.ok || r.raison === 'document') {
      const reste = loadPref<Record<string, string>>(LUS_EN_ATTENTE, {});
      delete reste[id];
      savePref(LUS_EN_ATTENTE, reste);
      if (r.ok && r.lu_le) majDoc(id, (d) => ({ ...d, lu_le: r.lu_le! }));
    }
  }
}

/* ---------- Signatures ---------- */

/** Signe un document « à signer » (la signature vaut lecture) ; sans réseau, l'envoi attend la prochaine mise à jour. */
export async function signer(doc: DocAgent, png: string): Promise<void> {
  const code = loadAccess()?.code;
  if (!code || doc.signe_le) return;
  const t = new Date().toISOString();
  majDoc(doc.id, (d) => ({ ...d, signe_le: t, lu_le: d.chantier_id ? (d.lu_le ?? t) : d.lu_le }));
  savePref(SIGNES_EN_ATTENTE, { ...loadPref<Record<string, { png: string; t: string }>>(SIGNES_EN_ATTENTE, {}), [doc.id]: { png, t } });
  await envoyerSignesEnAttente(code).catch(() => undefined);
  // Relue : le responsable voit aussitôt sa propre signature dans le suivi.
  void rafraichirDocuments();
}

async function envoyerSignesEnAttente(code: string) {
  const attente = loadPref<Record<string, { png: string; t: string }>>(SIGNES_EN_ATTENTE, {});
  for (const [id, x] of Object.entries(attente)) {
    const r = await rpc<{ ok: boolean; raison?: string; signe_le?: string }>('asp_doc_signer', { p_code: code, p_doc: id, p_signature: x.png });
    // Envoyée, ou refusée pour de bon (document retiré, signature illisible) : on ne la garde plus en attente.
    if (r.ok || r.raison === 'document' || r.raison === 'signature') {
      const reste = loadPref<Record<string, unknown>>(SIGNES_EN_ATTENTE, {});
      delete reste[id];
      savePref(SIGNES_EN_ATTENTE, reste);
      if (r.ok && r.signe_le) majDoc(id, (d) => ({ ...d, signe_le: r.signe_le! }));
    }
  }
}

/* ---------- Fichiers gardés sur le téléphone (IndexedDB) ---------- */

interface Fichier {
  id: string;
  octets: ArrayBuffer;
  type: TypeFichier;
  nom: string;
  t: number;
}
const DB = 'asp-docs-fichiers';
const STORE = 'f';

function ouvrir(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function requete<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await ouvrir();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const r = run(t.objectStore(STORE));
      t.oncomplete = () => resolve(r.result);
      t.onerror = () => reject(t.error ?? r.error);
      t.onabort = () => reject(t.error ?? new Error('Stockage du téléphone plein ?'));
    });
  } finally {
    db.close();
  }
}
const fichierLocal = (id: string) => requete<Fichier | undefined>('readonly', (s) => s.get(id) as IDBRequest<Fichier | undefined>).catch(() => undefined);
const idsLocaux = () => requete<IDBValidKey[]>('readonly', (s) => s.getAllKeys()).catch(() => [] as IDBValidKey[]);

/** Télécharge le fichier d'un document (lien de 10 minutes donné par le serveur). */
async function telecharger(doc: DocAgent): Promise<ArrayBuffer> {
  if (estDemo()) return fichierDemo(doc);
  const code = loadAccess()?.code;
  if (!code) throw new Error('Code d’accès manquant.');
  const r = await fonction<{ ok: boolean; raison?: string; url?: string }>({ action: 'lien', code, doc: doc.id });
  if (!r.ok || !r.url) throw new Error(r.raison === 'document' ? 'Ce document a été retiré.' : 'Document introuvable sur le serveur.');
  const res = await fetch(r.url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`Téléchargement impossible (${res.status})`);
  return res.arrayBuffer();
}

async function garder(doc: DocAgent, octets: ArrayBuffer) {
  await requete('readwrite', (s) => s.put({ id: doc.id, octets, type: doc.type, nom: doc.nom_fichier, t: Date.now() } satisfies Fichier));
  maj({ gardes: [...new Set([...etat.get().gardes, doc.id])] });
}

/** Le fichier d'un document : celui du téléphone, sinon téléchargé (et gardé). */
export async function obtenirFichier(doc: DocAgent): Promise<File> {
  const f = await fichierLocal(doc.id);
  const octets = f?.octets ?? (await telecharger(doc));
  if (!f) await garder(doc, octets).catch(() => undefined);
  return new File([octets], doc.nom_fichier, { type: doc.type });
}

let synchro: Promise<void> | null = null;
/** Télécharge ce qui manque (chantiers suivis, dossier personnel) et efface du téléphone ce qui n'y sert plus. */
export function synchroniserFichiers(): Promise<void> {
  synchro ??= (async () => {
    const e = etat.get();
    const voulus = aGarder(e.chantiers, e.perso, suivis.get());
    const ids = new Set(voulus.map((d) => d.id));
    const locaux = new Set((await idsLocaux()).map(String));
    for (const id of locaux) if (!ids.has(id)) await requete('readwrite', (s) => s.delete(id)).catch(() => undefined);
    const presents = voulus.filter((d) => locaux.has(d.id)).map((d) => d.id);
    maj({ gardes: presents });
    if (!estDemo() && !navigator.onLine) return;
    for (const d of voulus) {
      if (locaux.has(d.id)) continue;
      try {
        await garder(d, await telecharger(d));
      } catch {
        // Réseau coupé ou fichier retiré : on réessaiera à la prochaine mise à jour.
      }
    }
  })().finally(() => {
    synchro = null;
  });
  return synchro;
}

/* ---------- Dossier personnel ---------- */

function base64(octets: ArrayBuffer): string {
  const buf = new Uint8Array(octets);
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

export const MAX_DEPOT = 10 * 1024 * 1024;

export interface Depot {
  categorie: CategoriePerso;
  titre: string;
  reference: string;
  valide_au: string;
  fichier: File;
}

/** Un PDF tel quel, ou une photo réduite en JPEG. Lève une erreur au texte lisible. */
async function preparer(fichier: File): Promise<{ octets: ArrayBuffer; type: TypeFichier; nom: string }> {
  let octets: ArrayBuffer;
  let type: TypeFichier;
  let nom = fichier.name || 'document';
  if (fichier.type === 'application/pdf' || /\.pdf$/i.test(nom)) {
    octets = await fichier.arrayBuffer();
    type = 'application/pdf';
  } else {
    const r = await reduirePhoto(fichier, 1800);
    if (!r) throw new Error('Photo illisible : reprends-la avec l’appareil photo.');
    octets = r.jpeg;
    type = 'image/jpeg';
    nom = nom.replace(/\.[^.]*$/, '') + '.jpg';
  }
  if (octets.byteLength > MAX_DEPOT) throw new Error('Fichier trop lourd : 10 Mo au plus.');
  return { octets, type, nom };
}

/** L'agent met une photo (réduite) ou un PDF dans son dossier. Lève une erreur au texte lisible. */
export async function deposer(x: Depot): Promise<void> {
  const code = loadAccess()?.code;
  if (!code) throw new Error('Code d’accès manquant.');
  const { octets, type, nom } = await preparer(x.fichier);
  const meta = { categorie: x.categorie, titre: x.titre.trim(), reference: x.reference.trim(), valide_au: x.valide_au, nom_fichier: nom, type };
  if (estDemo()) {
    const doc = (await demoDocs('deposer', meta)) as DocAgent;
    await garder(doc, octets).catch(() => undefined);
    await rafraichirDocuments();
    return;
  }
  if (!navigator.onLine) throw new Error('Pas de réseau : réessaie quand le téléphone capte.');
  const r = await fonction<{ ok: boolean; raison?: string }>({ action: 'deposer', code, ...meta, fichier: base64(octets) }, 90_000);
  if (!r.ok) {
    throw new Error(
      r.raison === 'trop'
        ? 'Ton dossier est plein (30 documents) : retires-en un d’abord.'
        : r.raison === 'taille'
          ? 'Fichier trop lourd : 10 Mo au plus.'
          : r.raison === 'acces'
            ? 'Code d’accès refusé.'
            : 'Le serveur a refusé le document.',
    );
  }
  await rafraichirDocuments();
}

export interface Partage {
  chantier: string;
  /** Dans le dossier de cet agent du chantier (habilitation, accès aux emprises…), sinon dans la fiche du chantier. */
  agent?: string;
  /** Nouvelle version de ce document (retiré une fois la nouvelle enregistrée). */
  remplace?: string;
  categorie: Categorie;
  titre: string;
  reference: string;
  valide_au: string;
  a_signer: boolean;
  fichier: File;
}

const raisonPartage: Record<string, string> = {
  responsable: 'Tu n’es plus responsable de ce chantier.',
  agent: 'Cet agent n’est plus inscrit au chantier.',
  trop: 'Trop de documents : retires-en un d’abord.',
  taille: 'Fichier trop lourd : 10 Mo au plus.',
  document: 'Ce document a déjà été retiré.',
  demo: 'Pas en démonstration.',
  acces: 'Code d’accès refusé.',
};

/** Le responsable partage un document dans son chantier, ou l'envoie à un agent du chantier. */
export async function partager(x: Partage): Promise<void> {
  const code = loadAccess()?.code;
  if (!code) throw new Error('Code d’accès manquant.');
  const { octets, type, nom } = await preparer(x.fichier);
  const meta = {
    chantier: x.chantier,
    agent: x.agent ?? null,
    remplace: x.remplace ?? null,
    categorie: x.categorie,
    titre: x.titre.trim(),
    reference: x.reference.trim(),
    valide_au: x.valide_au,
    a_signer: x.a_signer,
    nom_fichier: nom,
    type,
  };
  if (estDemo()) {
    await demoDocs('partager', meta);
    await rafraichirDocuments();
    return;
  }
  if (!navigator.onLine) throw new Error('Pas de réseau : réessaie quand le téléphone capte.');
  const r = await fonction<{ ok: boolean; raison?: string }>({ action: 'partager', code, ...meta, fichier: base64(octets) }, 90_000);
  if (!r.ok) throw new Error(raisonPartage[r.raison ?? ''] ?? 'Le serveur a refusé le document.');
  await rafraichirDocuments();
}

/** Le responsable retire un document de son chantier, ou qu'il a envoyé à un agent. */
export async function retirerPartage(doc: DocAgent): Promise<void> {
  const code = loadAccess()?.code;
  if (!code) throw new Error('Code d’accès manquant.');
  if (estDemo()) await demoDocs('retirer', { doc: doc.id });
  else {
    if (!navigator.onLine) throw new Error('Pas de réseau : réessaie quand le téléphone capte.');
    const r = await fonction<{ ok: boolean; raison?: string }>({ action: 'retirer', code, doc: doc.id });
    if (!r.ok) throw new Error(r.raison === 'document' ? 'Retrait refusé : ce document n’est plus là, ou il n’est pas à toi de le retirer.' : 'Retrait impossible.');
  }
  await rafraichirDocuments();
}

/* ---------- Formations nécessaires (responsable du chantier) ---------- */

async function changerFormation(nom: string, corps: Record<string, unknown>): Promise<void> {
  const code = loadAccess()?.code;
  if (!code) throw new Error('Code d’accès manquant.');
  if (!estDemo() && !navigator.onLine) throw new Error('Pas de réseau : réessaie quand le téléphone capte.');
  const r = await rpc<{ ok: boolean; raison?: string }>(nom, { p_code: code, ...corps });
  if (!r.ok) {
    const raisons: Record<string, string> = {
      ...raisonPartage,
      trop: 'Trop de formations : retires-en une d’abord.',
      formation: 'Cette formation a déjà été retirée.',
    };
    throw new Error(raisons[r.raison ?? ''] ?? 'Le serveur a refusé la modification.');
  }
  await rafraichirDocuments();
}

/** Le responsable ajoute une formation nécessaire à la fiche de son chantier, ou la corrige (avec son id). */
export const poserFormation = (chantier: string, x: { id?: string; nom: string; detail: string }) =>
  changerFormation('asp_doc_formation_poser', { p_chantier: chantier, p_formation: x.id ?? null, p_nom: x.nom.trim(), p_detail: x.detail.trim() });

/** Le responsable retire une formation de la fiche de son chantier. */
export const retirerFormation = (f: Formation) => changerFormation('asp_doc_formation_retirer', { p_formation: f.id });

/** L'agent retire un document qu'il a déposé lui-même. */
export async function retirerPerso(doc: DocAgent): Promise<void> {
  const code = loadAccess()?.code;
  if (!code) throw new Error('Code d’accès manquant.');
  const r = await rpc<{ ok: boolean }>('asp_doc_retirer_perso', { p_code: code, p_doc: doc.id });
  if (!r.ok) throw new Error('Retrait refusé : seuls les documents que tu as ajoutés peuvent être retirés ici.');
  const e = etat.get();
  const perso = e.perso.filter((d) => d.id !== doc.id);
  savePref(CACHE, { chantiers: e.chantiers, perso, lu: e.lu, code: e.code });
  maj({ perso });
  await synchroniserFichiers();
}

/** À la sortie de la démo (ou d'un code) : plus rien des documents sur le téléphone. */
export function oublierDocuments() {
  for (const k of [CACHE, SUIVIS, LUS_EN_ATTENTE, SIGNES_EN_ATTENTE]) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* stockage indisponible */
    }
  }
  try {
    indexedDB.deleteDatabase(DB);
  } catch {
    /* IndexedDB indisponible */
  }
  suivis.set([]);
  etat.set({ ...VIDE, erreur: null, chargement: false, gardes: [] });
}

/** Les documents, relus au plus toutes les 2 minutes quand un écran les affiche, et au retour du réseau. */
export function useDocumentsVivants(): EtatDocs {
  const e = useDocuments();
  useEffect(() => {
    if (!e.lu || Date.now() - e.lu > 120_000) void rafraichirDocuments();
    const t = setInterval(() => document.visibilityState === 'visible' && void rafraichirDocuments(), 300_000);
    const reseau = () => void rafraichirDocuments();
    window.addEventListener('online', reseau);
    return () => {
      clearInterval(t);
      window.removeEventListener('online', reseau);
    };
  }, [e.lu]);
  return e;
}

/** Ce qui demande l'attention dans les documents (accueil, point sur l'onglet), ou null ; la liste est relue au plus
 * toutes les 2 minutes, puis toutes les 5 minutes. */
export function useAlerteDocuments(): { texte: string | null; urgent: boolean } {
  const e = useDocumentsVivants();
  const s = useSuivis();
  const a = alertes(e.chantiers, e.perso, s, jourLocal());
  return { texte: texteAlertes(a), urgent: a.perimesPerso > 0 || a.perimesChantier > 0 };
}
