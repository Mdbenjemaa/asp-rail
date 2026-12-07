/**
 * Photos du dossier de fin de mission : l'agent (ASP, agent PN, AP LAM / S9, poste de la chaîne) les prend pendant la
 * mission ; elles attendent sur le téléphone (IndexedDB) et entrent dans le dossier PDF à la clôture, chacune avec son
 * heure, la ligne et le PK si le GPS les a trouvés, et le commentaire de l'agent. Après la clôture, elles sont dans le
 * dossier archivé et effacées du téléphone.
 */
import { useEffect, useState } from 'react';
import { fmtLine, fmtPk } from './format';

/** Au-delà, le dossier risquerait de dépasser la limite d'envoi à l'entreprise (10 Mo). */
export const MAX_PHOTOS_DOSSIER = 10;
/** Plus grand côté d'une photo gardée (px) : assez net pour une demi-page A4, léger pour l'envoi. */
export const COTE_PHOTO = 1280;
/** Une position plus ancienne n'est pas écrite sous la photo (l'agent a pu bouger). */
export const AGE_POSITION_MAX = 10 * 60_000;

export interface PhotoMission {
  id: string;
  /** Mission à laquelle la photo appartient : « asp:<id> », « pn:<id> »… (voir cleMission). */
  mission: string;
  /** Heure de la prise (ms). */
  t: number;
  /** Ligne (code) et PK au moment de la photo, si le GPS les a trouvés. */
  ligne?: string;
  pk?: number;
  commentaire: string;
  /** Photo réduite, en JPEG (octets : Safari refuse parfois de garder un Blob dans IndexedDB). */
  jpeg: ArrayBuffer;
  w: number;
  h: number;
}

/** Photo prête pour le PDF : le JPEG, sa taille, et les lignes écrites dessous. */
export interface PhotoPdf {
  jpeg: Uint8Array;
  w: number;
  h: number;
  titre: string;
  commentaire: string;
}

export const cleMission = (type: string, id: string) => `${type}:${id}`;

/** Position du dernier repérage, telle que l'appli la prête aux écrans. */
export interface PositionPhoto {
  code: string;
  pk: number;
  /** Heure de la mesure GPS (ms). */
  at?: number;
  /** Placée à la main sur la carte : ce n'est pas le GPS. */
  manuel?: boolean;
}

/** Ligne et PK à écrire sous une photo prise à `t` : seulement d'un GPS récent, jamais d'une position posée à la main. */
export function lieuPhoto(ici: PositionPhoto | null | undefined, t: number): { ligne: string; pk: number } | null {
  if (!ici || ici.manuel || ici.at === undefined) return null;
  if (Math.abs(t - ici.at) > AGE_POSITION_MAX) return null;
  return { ligne: ici.code, pk: Math.round(ici.pk * 1000) / 1000 };
}

const deux = (n: number) => String(n).padStart(2, '0');

/** « Photo 2 · 14:32 · Ligne 830 000 · PK 12+345 » (la date en plus si la photo n'est pas du jour de la mission). */
export function titrePhoto(p: Pick<PhotoMission, 't' | 'ligne' | 'pk'>, n: number, jourMission?: string): string {
  const d = new Date(p.t);
  const jour = `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
  const heure = `${deux(d.getHours())}:${deux(d.getMinutes())}`;
  const quand = jourMission && jour !== jourMission ? `${deux(d.getDate())}/${deux(d.getMonth() + 1)} ${heure}` : heure;
  const lieu = p.ligne && p.pk !== undefined ? ` · Ligne ${fmtLine(p.ligne)} · PK ${fmtPk(p.pk)}` : '';
  return `Photo ${n} · ${quand}${lieu}`;
}

/** Taille d'une photo dans un cadre (mm), sans la déformer ni l'agrandir au-delà du cadre. */
export function ajuster(w: number, h: number, maxW: number, maxH: number): { w: number; h: number } {
  if (w <= 0 || h <= 0) return { w: maxW, h: maxH };
  const k = Math.min(maxW / w, maxH / h);
  return { w: w * k, h: h * k };
}

/** Réduit une photo (plus grand côté `max` px) en JPEG ; null si le téléphone ne sait pas la lire. */
export async function reduirePhoto(file: Blob, max = COTE_PHOTO): Promise<{ jpeg: ArrayBuffer; w: number; h: number } | null> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.75));
    return blob ? { jpeg: await blob.arrayBuffer(), w: c.width, h: c.height } : null;
  } catch {
    return null;
  }
}

/* ---------- Stockage sur le téléphone (IndexedDB) ---------- */

const DB = 'asp-photos';
const STORE = 'p';

function ouvrir(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex('mission', 'mission');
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
      t.onabort = () => reject(t.error ?? new Error('Enregistrement refusé par le téléphone (stockage plein ?).'));
    });
  } finally {
    db.close();
  }
}

const abonnes = new Set<() => void>();
const prevenir = () => abonnes.forEach((f) => f());

/** Photos d'une mission, de la plus ancienne à la plus récente. */
export async function photosDe(mission: string): Promise<PhotoMission[]> {
  const l = await requete<PhotoMission[]>('readonly', (s) => s.index('mission').getAll(mission) as IDBRequest<PhotoMission[]>);
  return l.sort((a, b) => a.t - b.t);
}

export async function ajouterPhoto(p: PhotoMission): Promise<void> {
  await requete('readwrite', (s) => s.put(p));
  prevenir();
}

export async function majPhoto(id: string, patch: Partial<Pick<PhotoMission, 'commentaire'>>): Promise<void> {
  const p = await requete<PhotoMission | undefined>('readonly', (s) => s.get(id) as IDBRequest<PhotoMission | undefined>);
  if (!p) return;
  await requete('readwrite', (s) => s.put({ ...p, ...patch }));
  prevenir();
}

export async function supprimerPhoto(id: string): Promise<void> {
  await requete('readwrite', (s) => s.delete(id));
  prevenir();
}

/** Après la clôture : les photos sont dans le dossier archivé, on libère la place. */
export async function supprimerPhotosDe(mission: string): Promise<void> {
  const l = await photosDe(mission);
  if (!l.length) return;
  await requete('readwrite', (s) => {
    let last: IDBRequest = s.delete(l[0].id);
    for (const p of l.slice(1)) last = s.delete(p.id);
    return last;
  });
  prevenir();
}

/** Photos d'une mission, tenues à jour ; null pendant la lecture. */
export function usePhotos(mission: string): PhotoMission[] | null {
  const [l, setL] = useState<PhotoMission[] | null>(null);
  useEffect(() => {
    let vivant = true;
    const lire = () =>
      void photosDe(mission)
        .then((x) => vivant && setL(x))
        .catch(() => vivant && setL([]));
    lire();
    abonnes.add(lire);
    return () => {
      vivant = false;
      abonnes.delete(lire);
    };
  }, [mission]);
  return l;
}

/** Photos d'une mission prêtes pour le PDF (les 10 premières). Sans stockage lisible : aucune. */
export async function photosPourPdf(mission: string, jourMission?: string): Promise<PhotoPdf[]> {
  const l = await photosDe(mission).catch(() => [] as PhotoMission[]);
  return l.slice(0, MAX_PHOTOS_DOSSIER).map((p, i) => ({
    jpeg: new Uint8Array(p.jpeg),
    w: p.w,
    h: p.h,
    titre: titrePhoto(p, i + 1, jourMission),
    commentaire: p.commentaire.trim(),
  }));
}
