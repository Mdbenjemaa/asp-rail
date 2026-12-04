/**
 * Écran d'aperçu d'un PDF : les pages en grand (dessinées sur le téléphone avec pdf.js, rien n'est envoyé), puis
 * « Partager ou enregistrer » ou « Fermer ». Toucher une page la grossit (et la rapetisse).
 */
import { useEffect, useRef, useState } from 'react';
import { envoyerFichier } from '../asp/partage';
import { apercuMonte, useApercu, type DemandeApercu } from '../lib/apercuPdf';
import { Icon } from './parts';

/** Pages au plus montrées (un dossier de clôture peut être long). */
const PAGES_MAX = 30;

async function dessinerPages(file: File, largeur: number, cible: HTMLElement, fini: () => boolean): Promise<number> {
  const [pdfjs, travailleur] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = travailleur.default;
  const tache = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), verbosity: 0 });
  const doc = await tache.promise;
  try {
    const n = Math.min(doc.numPages, PAGES_MAX);
    // Assez fin pour lire de près une fois grossi, sans épuiser la mémoire du téléphone.
    const ratio = Math.min(3, Math.max(1.5, window.devicePixelRatio || 1) * 2);
    for (let i = 1; i <= n && !fini(); i++) {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const vue = page.getViewport({ scale: Math.min(4, (largeur * ratio) / base.width) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vue.width);
      canvas.height = Math.floor(vue.height);
      canvas.className = 'apercu-page';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `Page ${i} sur ${doc.numPages}`);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vue, canvas }).promise;
      if (fini()) break;
      cible.appendChild(canvas);
    }
    return doc.numPages;
  } finally {
    void tache.destroy();
  }
}

function Apercu({ d }: { d: DemandeApercu }) {
  const pages = useRef<HTMLDivElement>(null);
  const [etat, setEtat] = useState<'charge' | 'pret' | 'erreur'>('charge');
  const [total, setTotal] = useState(0);
  const [grand, setGrand] = useState(false);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    const cible = pages.current;
    if (!cible) return;
    let fini = false;
    cible.replaceChildren();
    dessinerPages(d.file, Math.min(cible.clientWidth || 360, 900), cible, () => fini).then(
      (n) => {
        if (fini) return;
        setTotal(n);
        setEtat('pret');
      },
      () => {
        if (!fini) setEtat('erreur');
      },
    );
    return () => {
      fini = true;
    };
  }, [d]);

  useEffect(() => {
    const echap = (e: KeyboardEvent) => {
      if (e.key === 'Escape') d.fin('annule');
    };
    window.addEventListener('keydown', echap);
    return () => window.removeEventListener('keydown', echap);
  }, [d]);

  const envoyer = async () => {
    setEnvoi(true);
    const r = await envoyerFichier(d.file, d.titre);
    setEnvoi(false);
    // Partage annulé dans le menu du téléphone : l'aperçu reste ouvert pour réessayer.
    if (r !== 'annule') d.fin(r);
  };

  return (
    <div className="apercu" role="dialog" aria-modal="true" aria-label={`Aperçu du PDF ${d.file.name}`}>
      <header className="apercu-tete">
        <span>
          <b>Aperçu du PDF</b>
          <small>
            {d.file.name}
            {total > PAGES_MAX ? ` · ${PAGES_MAX} premières pages sur ${total}` : total > 1 ? ` · ${total} pages` : ''}
          </small>
        </span>
        <button className="apercu-fermer" onClick={() => d.fin('annule')} aria-label="Fermer l’aperçu">
          <Icon name="close" size={22} />
        </button>
      </header>
      <div
        className={`apercu-pages ${grand ? 'grand' : ''}`}
        ref={pages}
        onClick={() => setGrand((g) => !g)}
        aria-busy={etat === 'charge'}
        title={grand ? 'Toucher pour rapetisser' : 'Toucher pour grossir'}
      />
      {etat === 'charge' && <p className="apercu-info">Préparation de l’aperçu…</p>}
      {etat === 'erreur' && <p className="apercu-info">Aperçu impossible sur ce téléphone : le PDF reste prêt à être envoyé.</p>}
      <footer className="apercu-pied">
        {etat === 'pret' && <small>Touche une page pour la grossir.</small>}
        <button className="ds-btn primary wide" onClick={() => void envoyer()} disabled={envoi}>
          <Icon name="share" size={20} /> Partager ou enregistrer
        </button>
        <button className="ds-btn wide" onClick={() => d.fin('annule')}>
          Fermer
        </button>
      </footer>
    </div>
  );
}

/** À monter une fois à la racine : affiche l'aperçu demandé par partagerFichier. */
export function ApercuPdf() {
  const d = useApercu();
  useEffect(() => apercuMonte(), []);
  return d ? <Apercu key={d.file.name + d.titre} d={d} /> : null;
}
