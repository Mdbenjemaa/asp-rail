/**
 * Textes placés et couleurs d'une fiche « Équipes d'annonce » (PDF), lus dans le navigateur : la page est dessinée,
 * puis la couleur du texte et celle de sa case sont prises sur les pixels (les cases sont souvent en dégradé, sans
 * couleur unie lisible dans le PDF). Une page = une fiche.
 */
import type { Rgb, Texte } from './fiche';

const ECHELLE = 2;

const q = (v: number) => (v >> 4) * 16 + 8;
const dist = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Couleur de fond (la plus fréquente) et du texte (la plus fréquente loin du fond) d'un rectangle de pixels. */
export function couleursDe(px: Uint8ClampedArray): { c: Rgb; f: Rgb } {
  const compte = new Map<number, number>();
  const cleDe = (i: number) => (q(px[i]) << 16) | (q(px[i + 1]) << 8) | q(px[i + 2]);
  for (let i = 0; i + 3 < px.length; i += 4) {
    const k = cleDe(i);
    compte.set(k, (compte.get(k) ?? 0) + 1);
  }
  const rgb = (k: number): Rgb => [(k >> 16) & 255, (k >> 8) & 255, k & 255];
  let fond = 0xffffff;
  let max = -1;
  for (const [k, n] of compte) if (n > max) [fond, max] = [k, n];
  const f = rgb(fond);
  let texte: Rgb = f[0] + f[1] + f[2] > 380 ? [8, 8, 8] : [248, 248, 248];
  max = -1;
  for (const [k, n] of compte) {
    if (n > max && dist(rgb(k), f) > 90) {
      texte = rgb(k);
      max = n;
    }
  }
  return { c: texte, f };
}

/** Morceaux voisins d'une même ligne et de mêmes couleurs : un seul texte (« MARTIN », « . », « P »). */
export function fusionner(textes: Texte[]): Texte[] {
  const tri = [...textes].sort((a, b) => (Math.abs(a.y - b.y) < 2 ? a.x - b.x : a.y - b.y));
  const out: Texte[] = [];
  for (const t of tri) {
    const p = out[out.length - 1];
    const ecart = p ? t.x - (p.x + p.l) : Infinity;
    if (p && Math.abs(p.y - t.y) < 2 && ecart > -1 && ecart < Math.max(p.h, t.h) * 0.8 && dist(p.c, t.c) < 60 && dist(p.f, t.f) < 60) {
      p.s = `${p.s}${ecart > Math.max(p.h, t.h) * 0.15 ? ' ' : ''}${t.s}`;
      p.l = t.x + t.l - p.x;
      p.h = Math.max(p.h, t.h);
      continue;
    }
    out.push({ ...t });
  }
  return out;
}

export async function textesDuPdf(donnees: ArrayBuffer): Promise<Texte[][]> {
  const [pdfjs, travailleur] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = travailleur.default;
  const tache = pdfjs.getDocument({ data: new Uint8Array(donnees), verbosity: 0 });
  const doc = await tache.promise;
  try {
    const pages: Texte[][] = [];
    for (let n = 1; n <= Math.min(doc.numPages, 20); n++) {
      const page = await doc.getPage(n);
      const vue = page.getViewport({ scale: ECHELLE });
      const toile = document.createElement('canvas');
      toile.width = Math.ceil(vue.width);
      toile.height = Math.ceil(vue.height);
      const ctx = toile.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Dessin de la page impossible sur ce téléphone.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, toile.width, toile.height);
      await page.render({ canvasContext: ctx, viewport: vue, canvas: toile }).promise;
      const contenu = await page.getTextContent();
      const textes: Texte[] = [];
      for (const it of contenu.items) {
        if (!('str' in it) || !it.str.trim()) continue;
        const [a, b, c, d, e, f] = it.transform as number[];
        const [x, yBase] = vue.convertToViewportPoint(e, f) as [number, number];
        const h = Math.max(4, Math.hypot(c, d) || Math.hypot(a, b)) * ECHELLE;
        const l = Math.max(2, it.width * ECHELLE);
        const x0 = Math.max(0, Math.floor(x - 2));
        const y0 = Math.max(0, Math.floor(yBase - h - 2));
        const x1 = Math.min(toile.width, Math.ceil(x + l + 2));
        const y1 = Math.min(toile.height, Math.ceil(yBase + h * 0.25 + 2));
        if (x1 <= x0 || y1 <= y0) continue;
        const { c: couleur, f: fond } = couleursDe(ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data);
        textes.push({ s: it.str, x: x / ECHELLE, y: (yBase - h) / ECHELLE, l: l / ECHELLE, h: h / ECHELLE, c: couleur, f: fond });
      }
      pages.push(fusionner(textes));
      page.cleanup();
    }
    return pages;
  } finally {
    void tache.destroy();
  }
}
