/**
 * Documents de l'agent, côté téléphone : la liste (lue sur le serveur, gardée pour les moments sans réseau), les
 * chantiers qu'il suit (leurs documents sont téléchargés et gardés sur le téléphone, et leurs nouveautés comptent dans
 * les alertes), les fichiers eux-mêmes (IndexedDB), « J'ai lu » et les signatures (envoyés dès que le réseau
 * revient) et son dossier personnel (dépôt d'une photo ou d'un PDF, retrait de ce qu'il a déposé). Le responsable d'un
 * chantier y partage des documents, ou en envoie un dans le dossier d'un agent du chantier.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { exigerProprietaire, proprietaireActuel, proprietaireDe } from '../access/proprietaire';
import { acquitter, enAttente, retenir, type EnAttente } from './attente';
import { estDemo, loadAccess } from '../access/gate';
import { demoDocs, fichierDemo } from '../demo/documents';
import { loadPref, savePref } from '../lib/me';
import { magasin } from '../lib/magasin';
import { reduirePhoto } from '../lib/photos';
import { SB_KEY, SB_URL } from '../lib/server';
import { aGarder, alertes, jourLocal, lireChantier, lireDoc, texteAlertes, type Categorie, type CategoriePerso, type ChantierDocs, type DocAgent, type Formation, type TypeFichier } from './documents';

const CACHE = 'asp-documents-v1';
const SUIVIS = 'asp-docs-suivis';
const cle = (k: string, auteur = proprietaireActuel()) => k + ':' + exigerProprietaire(auteur);

interface Liste {
  chantiers: ChantierDocs[];
  perso: DocAgent[];
  /** Dernière lecture sur le serveur (ms), ou null. */
  lu: number | null;
  auteur?: string;
}
const VIDE: Liste = { chantiers: [], perso: [], lu: null };
function copie(): Liste {
  const auteur = proprietaireActuel();
  if (!auteur) return VIDE;
  const l = loadPref<Liste>(cle(CACHE, auteur), { ...VIDE, auteur });
  // Normaliser les champs de la fiche sans réintroduire l'ancienne copie commune.
  return l.auteur === auteur ? { ...l, ...lireListe(l) } : { ...VIDE, auteur };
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

const lireSuivis = () => proprietaireActuel() ? loadPref<string[]>(cle(SUIVIS), []) : [];
const suivis = magasin<string[]>(lireSuivis);

export function changerDossierAgent() {
  suivis.set(lireSuivis());
  etat.set({ ...copie(), erreur: null, chargement: false, gardes: [] });
  void rafraichirDocuments();
}

export const useSuivis = () => useSyncExternalStore(suivis.abonner, suivis.get);
export const suit = (id: string) => suivis.get().includes(id);
/** Suivre un chantier : ses documents sont gardés sur le téléphone et ses nouveautés signalées. */
export function suivre(id: string, oui: boolean) {
  const l = suivis.get().filter((x) => x !== id);
  if (oui) l.push(id);
  savePref(cle(SUIVIS), l);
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

function lireListe(r: { chantiers?: unknown; perso?: unknown }): Omit<Liste, 'lu' | 'auteur'> {
  const chantiers = (Array.isArray(r.chantiers) ? r.chantiers : []).map(lireChantier).filter((c): c is ChantierDocs => !!c);
  const perso = (Array.isArray(r.perso) ? r.perso : []).map(lireDoc).filter((d): d is DocAgent => !!d);
  return { chantiers, perso };
}

const lecturesEnCours = new Map<string, Promise<void>>();

/** Un rafraîchissement tardif ne peut pas remplacer les documents d'une autre session. */
export function rafraichirDocuments(): Promise<void> {
  const acces = loadAccess();
  const auteur = proprietaireDe(acces);
  if (!acces || !auteur || (!acces.demo && !navigator.onLine)) return Promise.resolve();
  const enCours = lecturesEnCours.get(auteur);
  if (enCours) return enCours;
  const ici = () => proprietaireActuel() === auteur;
  const lecture = (async () => {
    maj({ chargement: true });
    try {
      await envoyerAttente(auteur);
      if (!ici()) return;
      const r = await rpc<{ ok: boolean; raison?: string; chantiers?: unknown; perso?: unknown }>('asp_docs', { p_code: acces.code });
      if (!ici()) return;
      if (!r.ok) {
        maj({ erreur: r.raison === 'acces' ? 'Code d’accès refusé : documents non mis à jour.' : 'Documents : mise à jour impossible.' });
        return;
      }
      const l: Liste = { ...lireListe(r), lu: Date.now(), auteur };
      const attente = enAttente(auteur);
      const garde = (d: DocAgent): DocAgent => ({
        ...d,
        lu_le: d.lu_le ?? attente['lu:' + d.id]?.t ?? (d.chantier_id ? attente['signature:' + d.id]?.t : undefined) ?? null,
        signe_le: d.signe_le ?? attente['signature:' + d.id]?.t ?? null,
      });
      for (const c of l.chantiers) c.documents = c.documents.map(garde);
      l.perso = l.perso.map(garde);
      savePref(cle(CACHE, auteur), l);
      maj({ ...l, erreur: null });
    } catch {
      if (ici()) maj({ erreur: 'Documents : pas de réseau, voici la copie du téléphone.' });
    } finally {
      if (ici()) maj({ chargement: false });
    }
    if (ici()) await synchroniserFichiers();
  })().finally(() => lecturesEnCours.delete(auteur));
  lecturesEnCours.set(auteur, lecture);
  return lecture;
}

/* ---------- Lectures et signatures ---------- */

function majDoc(auteur: string, id: string, f: (d: DocAgent) => DocAgent) {
  const e = etat.get();
  if (auteur !== proprietaireActuel() || e.auteur !== auteur) return;
  const chantiers = e.chantiers.map((c) => ({ ...c, documents: c.documents.map((d) => (d.id === id ? f(d) : d)) }));
  const perso = e.perso.map((d) => (d.id === id ? f(d) : d));
  savePref(cle(CACHE, auteur), { chantiers, perso, lu: e.lu, auteur });
  maj({ chantiers, perso });
}

const envois = new Map<string, Promise<void>>();

async function transmettre(auteur: string, x: EnAttente) {
  const acces = loadAccess();
  if (!acces || proprietaireDe(acces) !== auteur || (!acces.demo && !navigator.onLine)) return;
  const nom = x.png === undefined ? 'asp_doc_lu' : 'asp_doc_signer';
  const r = await rpc<{ ok: boolean; raison?: string; signe_le?: string; lu_le?: string }>(
    acces.demo ? nom : nom + '_v2',
    { p_code: acces.code, p_proprietaire: auteur, p_doc: x.id, p_signature: x.png },
  );
  if (r.ok) {
    acquitter(auteur, x);
    majDoc(auteur, x.id, (d) => ({ ...d, signe_le: r.signe_le ?? d.signe_le, lu_le: r.lu_le ?? d.lu_le }));
  } else if (r.raison === 'signature' || r.raison === 'document') {
    acquitter(auteur, x);
    majDoc(auteur, x.id, (d) => ({ ...d, signe_le: x.png ? null : d.signe_le, lu_le: d.lu_le === x.t ? null : d.lu_le }));
    if (proprietaireActuel() === auteur) maj({ erreur: 'Envoi refusé. Vérifie le document avant de recommencer.' });
  }
}

async function envoyerAttente(auteur: string) {
  for (const [k, x] of Object.entries(enAttente(auteur))) {
    if (auteur !== proprietaireActuel()) return;
    if (enAttente(auteur)[k]?.t !== x.t) continue;
    const id = auteur + ':' + k;
    const p = envois.get(id) ?? transmettre(auteur, x).finally(() => envois.delete(id));
    envois.set(id, p);
    await p;
  }
}

/** Accusé local uniquement. La confirmation distante passe par la relecture du serveur. */
export function noterDocument(doc: DocAgent, attendu: string | null, png?: string) {
  const auteur = exigerProprietaire(attendu);
  if (etat.get().auteur !== auteur) throw new Error('Rouvre tes documents avec ton code.');
  const t = new Date().toISOString();
  retenir(auteur, { id: doc.id, t, png });
  majDoc(auteur, doc.id, (d) => ({ ...d, signe_le: png ? t : d.signe_le, lu_le: d.chantier_id ? (d.lu_le ?? t) : d.lu_le }));
  if (!estDemo() && !navigator.onLine) return t;
  void envoyerAttente(auteur).then(() => {
    if (auteur === proprietaireActuel()) void rafraichirDocuments();
  }).catch(() => undefined);
  return t;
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
    const req = indexedDB.open(cle(DB), 1);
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
  const auteur = proprietaireActuel();
  await requete('readwrite', (s) => s.put({ id: doc.id, octets, type: doc.type, nom: doc.nom_fichier, t: Date.now() } satisfies Fichier));
  if (auteur !== proprietaireActuel()) return;
  maj({ gardes: [...new Set([...etat.get().gardes, doc.id])] });
}

/** Le fichier d'un document : celui du téléphone, sinon téléchargé (et gardé). */
export async function obtenirFichier(doc: DocAgent): Promise<File> {
  const auteur = proprietaireActuel();
  const f = await fichierLocal(doc.id);
  exigerProprietaire(auteur);
  const octets = f?.octets ?? (await telecharger(doc));
  exigerProprietaire(auteur);
  if (!f) await garder(doc, octets).catch(() => undefined);
  exigerProprietaire(auteur);
  return new File([octets], doc.nom_fichier, { type: doc.type });
}

let synchro: Promise<void> | null = null;
/** Télécharge ce qui manque (chantiers suivis, dossier personnel) et efface du téléphone ce qui n'y sert plus. */
export function synchroniserFichiers(): Promise<void> {
  synchro ??= (async () => {
    const e = etat.get();
    if (!e.auteur || e.auteur !== proprietaireActuel()) return;
    const voulus = aGarder(e.chantiers, e.perso, suivis.get());
    const ids = new Set(voulus.map((d) => d.id));
    const locaux = new Set((await idsLocaux()).map(String));
    for (const id of locaux) {
      if (e.auteur !== proprietaireActuel()) return;
      if (!ids.has(id)) await requete('readwrite', (s) => s.delete(id)).catch(() => undefined);
    }
    if (e.auteur !== proprietaireActuel()) return;
    const presents = voulus.filter((d) => locaux.has(d.id)).map((d) => d.id);
    maj({ gardes: presents });
    if (!estDemo() && !navigator.onLine) return;
    for (const d of voulus) {
      if (locaux.has(d.id)) continue;
      try {
        if (e.auteur !== proprietaireActuel()) return;
        const octets = await telecharger(d);
        if (e.auteur !== proprietaireActuel()) return;
        await garder(d, octets);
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
  if (!e.auteur || e.auteur !== proprietaireActuel()) return;
  savePref(cle(CACHE), { chantiers: e.chantiers, perso, lu: e.lu, auteur: e.auteur });
  maj({ perso });
  await synchroniserFichiers();
}

/** À la sortie de la démo (ou d'un code) : plus rien des documents sur le téléphone. */
export function oublierDocuments() {
  for (const k of [CACHE, SUIVIS, 'asp-docs-attente-v2']) {
    try {
      localStorage.removeItem(cle(k));
    } catch {
      /* stockage indisponible */
    }
  }
  try {
    indexedDB.deleteDatabase(cle(DB));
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
