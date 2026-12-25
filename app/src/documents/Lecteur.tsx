/**
 * Lecteur d'un document (PDF ou photo), en plein écran, même sans réseau une fois le fichier gardé. Un long PDF
 * (un PPSPS de cent pages) se dessine au fil du défilement : seules les pages proches de l'écran existent en mémoire.
 * Toucher une page la grossit. En bas : « J'ai lu » (documents de chantier) ou la signature au doigt (documents à
 * signer), partager ou enregistrer, retirer ; et, pour le responsable du chantier, qui a lu ou signé.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PadSignature } from '../asp/ExportPdf';
import { envoyerFichier } from '../asp/partage';
import { Icon } from '../components/parts';
import { texteLu, texteSigne, validite, type DocAgent } from './documents';
import { proprietaireActuel } from '../access/proprietaire';
import { noterDocument, obtenirFichier } from './stock';

type PdfDoc = { numPages: number; getPage: (n: number) => Promise<PdfPage> };
type PdfPage = {
  getViewport: (o: { scale: number }) => { width: number; height: number };
  render: (o: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number }; canvas: HTMLCanvasElement }) => { promise: Promise<void> };
};

/** Pages au plus (au-delà, le document s'ouvre mieux dans une autre appli : bouton Partager). */
const PAGES_MAX = 400;
const aujourdhui = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Pages d'un PDF dessinées quand elles approchent de l'écran, effacées quand elles s'en éloignent. */
async function monterPdf(file: File, cible: HTMLElement, defile: HTMLElement, fini: () => boolean): Promise<{ total: number; arreter: () => void }> {
  const [pdfjs, travailleur] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = travailleur.default;
  // C'est la tâche de chargement qu'on détruit (comme l'aperçu du PDF de fin de mission).
  const tache = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), verbosity: 0 });
  const doc = (await tache.promise) as unknown as PdfDoc;
  if (fini()) {
    void tache.destroy();
    return { total: 0, arreter: () => undefined };
  }
  const n = Math.min(doc.numPages, PAGES_MAX);
  const premiere = (await doc.getPage(1)).getViewport({ scale: 1 });
  const largeur = Math.min(defile.clientWidth || 360, 900);
  const ratio = Math.min(3, Math.max(1.5, window.devicePixelRatio || 1) * 2);
  const enCours = new Set<number>();
  const cases: HTMLDivElement[] = [];
  for (let i = 1; i <= n; i++) {
    const c = document.createElement('div');
    c.className = 'lect-page';
    c.dataset.page = String(i);
    c.style.aspectRatio = `${premiere.width} / ${premiere.height}`;
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', `Page ${i} sur ${doc.numPages}`);
    cible.appendChild(c);
    cases.push(c);
  }
  const dessiner = async (c: HTMLDivElement) => {
    const i = Number(c.dataset.page);
    if (enCours.has(i) || c.firstChild) return;
    enCours.add(i);
    try {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const vue = page.getViewport({ scale: Math.min(4, (largeur * ratio) / base.width) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vue.width);
      canvas.height = Math.floor(vue.height);
      const ctx = canvas.getContext('2d');
      if (!ctx || fini()) return;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vue, canvas }).promise;
      if (fini() || !c.isConnected) return;
      c.style.aspectRatio = `${base.width} / ${base.height}`;
      c.replaceChildren(canvas);
      c.classList.add('dessinee');
    } catch {
      // Page illisible : la case reste blanche.
    } finally {
      enCours.delete(i);
    }
  };
  const proche = new IntersectionObserver(
    (entrees) => {
      for (const e of entrees) {
        const c = e.target as HTMLDivElement;
        if (e.isIntersecting) void dessiner(c);
        else if (c.firstChild) {
          // Loin de l'écran : on rend la mémoire (la case garde sa taille).
          c.replaceChildren();
          c.classList.remove('dessinee');
        }
      }
    },
    { root: defile, rootMargin: '1200px 0px' },
  );
  cases.forEach((c) => proche.observe(c));
  return {
    total: doc.numPages,
    arreter: () => {
      proche.disconnect();
      void tache.destroy();
    },
  };
}

export function Lecteur(p: {
  doc: DocAgent;
  onClose: () => void;
  onToast: (t: string) => void;
  onRetirer?: () => void;
  texteRetirer?: string;
  /** Espace administrateur : le fichier vient de l'espace de stockage, et pas de « J'ai lu ». */
  charger?: (d: DocAgent) => Promise<File>;
  /** Le document d'un autre agent (vu par le responsable) : ni « J'ai lu » ni signature. Comme `doc.consultation`. */
  consultation?: boolean;
  /** En bas, avant les boutons : le suivi et les actions du responsable. */
  pied?: ReactNode;
}) {
  const { doc, charger } = p;
  const defile = useRef<HTMLDivElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  const [fichier, setFichier] = useState<File | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [etat, setEtat] = useState<'charge' | 'pret' | 'erreur'>('charge');
  const [erreur, setErreur] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [grand, setGrand] = useState(false);
  const [auteur] = useState(proprietaireActuel);
  const [lu, setLu] = useState(doc.lu_le);
  const [signe, setSigne] = useState(doc.signe_le);
  const [signature, setSignature] = useState<'ferme' | 'ouvert'>('ferme');
  const [compris, setCompris] = useState(false);
  const [png, setPng] = useState<string | null>(null);
  const moi = !charger && !p.consultation && !doc.consultation;
  const v = validite(doc.valide_au, aujourdhui());

  useEffect(() => {
    let fini = false;
    let arreter = () => undefined as void;
    let url: string | null = null;
    (charger ?? obtenirFichier)(doc)
      .then(async (f) => {
        if (fini) return;
        setFichier(f);
        if (doc.type !== 'application/pdf') {
          url = URL.createObjectURL(f);
          setImage(url);
          setEtat('pret');
          return;
        }
        const cible = pages.current;
        const zone = defile.current;
        if (!cible || !zone) return;
        const m = await monterPdf(f, cible, zone, () => fini);
        arreter = m.arreter;
        if (fini) return m.arreter();
        setTotal(m.total);
        setEtat('pret');
      })
      .catch((e: unknown) => {
        if (fini) return;
        setErreur(e instanceof Error && e.message ? e.message : 'Document illisible.');
        setEtat('erreur');
      });
    const cible = pages.current;
    return () => {
      fini = true;
      arreter();
      if (url) URL.revokeObjectURL(url);
      cible?.replaceChildren();
    };
  }, [doc, charger]);

  useEffect(() => {
    const echap = (e: KeyboardEvent) => {
      if (e.key === 'Escape') p.onClose();
    };
    window.addEventListener('keydown', echap);
    return () => window.removeEventListener('keydown', echap);
  }, [p]);

  const partager = async () => {
    if (!fichier) return;
    const r = await envoyerFichier(fichier, doc.titre);
    if (r === 'telecharge') p.onToast('Document enregistré dans les téléchargements.');
  };
  const noter = (dessin?: string) => {
    try {
      const t = noterDocument(doc, auteur, dessin);
      if (dessin) {
        setSigne(t);
        setSignature('ferme');
      }
      if (doc.chantier_id) setLu(t);
      p.onToast((dessin ? 'Signature enregistrée' : 'Lecture notée') + ' sur ce téléphone. Réception à confirmer.');
    } catch {
      p.onToast('Enregistrement impossible. Vérifie ton code et l’espace disponible sur le téléphone.');
    }
  };

  return (
    <div className="apercu lecteur" role="dialog" aria-modal="true" aria-label={`Document : ${doc.titre}`}>
      <header className="apercu-tete">
        <span>
          <b>{doc.titre}</b>
          <small>
            {[doc.reference, total > 1 ? `${total} pages` : null, v?.texte].filter(Boolean).join(' · ') || doc.nom_fichier}
          </small>
        </span>
        <button className="apercu-fermer" onClick={p.onClose} aria-label="Fermer le document">
          <Icon name="close" size={22} />
        </button>
      </header>
      <div
        className={`apercu-pages ${grand ? 'grand' : ''}`}
        ref={defile}
        onClick={() => setGrand((g) => !g)}
        aria-busy={etat === 'charge'}
        title={grand ? 'Toucher pour rapetisser' : 'Toucher pour grossir'}
      >
        {image && <img className="lect-image" src={image} alt={doc.titre} />}
        <div ref={pages} className="lect-pdf" />
      </div>
      {etat === 'charge' && <p className="apercu-info">Ouverture du document…</p>}
      {etat === 'erreur' && (
        <p className="apercu-info">
          {erreur}
          <br />
          {navigator.onLine ? '' : 'Pas de réseau : ce document n’est pas encore gardé sur ton téléphone.'}
        </p>
      )}
      <footer className="apercu-pied">
        {total > PAGES_MAX && <small>Les {PAGES_MAX} premières pages sont affichées : partage-le pour tout lire.</small>}
        {moi &&
          doc.a_signer &&
          (signe ? (
            <small className="lect-lu">
              <Icon name="check" size={16} /> {texteSigne(signe)}
            </small>
          ) : signature === 'ouvert' ? (
            <div className="mat-signer lect-signer">
              <label className="mat-coche">
                <input type="checkbox" checked={compris} onChange={(e) => setCompris(e.target.checked)} />
                J’ai lu et compris ce document
              </label>
              <PadSignature onChange={setPng} label="Ta signature" />
              <button className="ds-btn primary wide" onClick={() => png && compris && noter(png)} disabled={!png || !compris}>
                <Icon name="check" size={20} /> Je signe
              </button>
            </div>
          ) : (
            <button className="ds-btn primary wide" onClick={() => setSignature('ouvert')} disabled={etat !== 'pret'}>
              <Icon name="check" size={20} /> Signer ce document
            </button>
          ))}
        {moi &&
          doc.chantier_id &&
          !doc.a_signer &&
          (lu ? (
            <small className="lect-lu">
              <Icon name="check" size={16} /> {texteLu(lu)}
            </small>
          ) : (
            <button className="ds-btn primary wide" onClick={() => noter()} disabled={etat !== 'pret'}>
              <Icon name="check" size={20} /> J’ai lu ce document
            </button>
          ))}
        {p.pied}
        <button className="ds-btn wide" onClick={() => void partager()} disabled={!fichier}>
          <Icon name="share" size={20} /> Partager ou enregistrer
        </button>
        {p.onRetirer && (
          <button className="ds-btn text danger" onClick={p.onRetirer}>
            <Icon name="trash" size={18} /> {p.texteRetirer ?? 'Retirer de mon dossier'}
          </button>
        )}
      </footer>
    </div>
  );
}
