/** Outils du tournage : ouvrir l'appli comme un agent, et filmer chaque écran avant le toucher. */
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';

export const OUT = join(import.meta.dirname, 'out', 'images');
export const MANIFESTE = join(import.meta.dirname, 'out', 'manifeste.jsonl');
mkdirSync(OUT, { recursive: true });

export const LIEUSAINT = { latitude: 48.64362, longitude: 2.56256 };
export const NOM = 'Karim B.';

let chap = 0;
let n = 0;
let nomChap = '';

/** Début d'un chapitre de la vidéo. */
export function chapitre(num: number, nom: string) {
  chap = num;
  nomChap = nom;
  n = 0;
}

export interface Etape {
  titre: string;
  texte: string;
  /** Ce qu'on touche ensuite : entouré sur l'image, puis touché. */
  tap?: Locator;
  /** Toucher sans l'entourer (par exemple un bouton déjà évident). */
  sansCercle?: boolean;
  /** Ne pas toucher après la capture. */
  sansToucher?: boolean;
  /** Attente avant la capture (animations). */
  attente?: number;
  /** Durée à l'écran en secondes (sinon calculée d'après le texte). */
  duree?: number;
}

/** Une scène : capture de l'écran (JPEG) et son texte, puis le toucher. */
export async function etape(page: Page, e: Etape) {
  if (e.tap) await e.tap.scrollIntoViewIfNeeded();
  await page.waitForTimeout(e.attente ?? 600);
  const box = e.tap && !e.sansCercle ? await e.tap.boundingBox() : null;
  n += 1;
  const fichier = `${String(chap).padStart(2, '0')}-${String(n).padStart(2, '0')}.jpg`;
  await page.screenshot({ path: join(OUT, fichier), type: 'jpeg', quality: 92 });
  appendFileSync(MANIFESTE, `${JSON.stringify({ fichier, chap, nomChap, titre: e.titre, texte: e.texte, tap: box, duree: e.duree ?? null })}\n`);
  if (e.tap && !e.sansToucher) await e.tap.click();
}

/** Carte de titre ou de questions-réponses, sans capture d'écran. */
export function carte(c: { type: 'titre' | 'question' | 'quiz' | 'fin'; titre: string; texte?: string; reponse?: string; duree?: number }) {
  n += 1;
  appendFileSync(MANIFESTE, `${JSON.stringify({ fichier: null, chap, nomChap, carte: c.type, titre: c.titre, texte: c.texte ?? '', reponse: c.reponse ?? null, duree: c.duree ?? null, n })}\n`);
}

/** Bloque le serveur et ce qui sort de l'appli, sauf les fonds de carte ; simule le serveur si besoin. */
export async function monde(page: Page) {
  await page.context().route(/^https?:\/\/(?!127\.0\.0\.1|localhost|tiles\.openfreemap\.org|data\.geopf\.fr)/, (route) => route.abort('internetdisconnected'));
}

export async function ouvrir(page: Page, opts: { storage?: Record<string, unknown>; gate?: boolean; premier?: boolean; path?: string; gps?: { latitude: number; longitude: number } } = {}) {
  await monde(page);
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ ...(opts.gps ?? LIEUSAINT), accuracy: 4 });
  const storage: Record<string, unknown> = {
    'asp-install-plus-tard': Date.now(),
    'asp-theme': 'jour',
    ...(opts.premier ? {} : { 'asp-ack-v1': true }),
    ...(opts.gate ? {} : { 'asp-acces': { code: 'ASPR2026', nom: NOM, verifie: Date.now() } }),
    ...opts.storage,
  };
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('tournage')) return;
    sessionStorage.setItem('tournage', '1');
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  }, storage);
  await page.goto(opts.path ?? './');
}

/** Partage du téléphone simulé (PDF, messages). */
export async function partageSimule(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => undefined });
  });
}

/** Attend que la carte ait fini de dessiner. */
export async function carteDessinee(page: Page) {
  await page.waitForFunction(() => !!(window as unknown as { __aspMap?: unknown }).__aspMap);
  await page.evaluate(
    () =>
      new Promise<void>((r) => {
        const m = (window as unknown as { __aspMap: { loaded: () => boolean; once: (e: string, f: () => void) => void } }).__aspMap;
        if (m.loaded()) setTimeout(r, 800);
        else m.once('idle', () => setTimeout(r, 300));
      }),
  );
}

export { expect };

/** Signature au doigt dans un cadre de signature. */
export async function signer(page: Page, cadre: Locator) {
  await cadre.scrollIntoViewIfNeeded();
  let box = (await cadre.boundingBox())!;
  for (let k = 0; k < 20; k++) {
    await page.waitForTimeout(100);
    const b = (await cadre.boundingBox())!;
    if (Math.abs(b.y - box.y) < 0.5) break;
    box = b;
  }
  await page.mouse.move(box.x + 30, box.y + box.height * 0.6);
  await page.mouse.down();
  for (const [dx, dy] of [
    [55, -28],
    [85, 18],
    [120, -24],
    [160, 14],
    [200, -10],
    [240, 8],
  ])
    await page.mouse.move(box.x + dx, box.y + box.height * 0.5 + dy, { steps: 5 });
  await page.mouse.up();
}

/** Point de la ligne 830 000 à ce PK (fiche de ligne livrée avec l'appli). */
export { pointAtPk } from '../e2e/helpers';
