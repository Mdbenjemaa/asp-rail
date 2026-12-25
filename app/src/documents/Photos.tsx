/**
 * Photos d'un chantier, en haut de sa fiche : on les fait défiler du doigt, on en agrandit une. Le responsable en ajoute
 * depuis son téléphone, et en retire une depuis le lecteur.
 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/parts';
import type { ChantierDocs, DocAgent } from './documents';
import { obtenirFichier, partager } from './stock';

/** Une photo : son fichier vient du téléphone s'il y est gardé, sinon du serveur. */
function Photo({ d, charger }: { d: DocAgent; charger: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [erreur, setErreur] = useState(false);
  const vue = useRef(d);
  useEffect(() => {
    if (!charger) return;
    let fini = false;
    let u: string | null = null;
    obtenirFichier(vue.current)
      .then((f) => {
        if (fini) return;
        u = URL.createObjectURL(f);
        setUrl(u);
      })
      .catch(() => !fini && setErreur(true));
    return () => {
      fini = true;
      if (u) URL.revokeObjectURL(u);
    };
  }, [charger]);
  return <div className="fc-photo">{url ? <img src={url} alt={d.titre} /> : <small>{erreur ? 'Photo pas encore gardée : il faut du réseau.' : 'Chargement…'}</small>}</div>;
}

export function PhotosChantier({ c, onOuvrir, onToast }: { c: ChantierDocs; onOuvrir: (d: DocAgent) => void; onToast: (t: string) => void }) {
  const [vue, setVue] = useState(0);
  const [vues, setVues] = useState(1);
  const [busy, setBusy] = useState(false);
  const champ = useRef<HTMLInputElement>(null);
  const n = c.photos.length;
  const i = Math.min(vue, n - 1);
  // Une photo ajoutée arrive en tête : on la montre (sinon le navigateur reste calé sur l'ancienne).
  const premiere = c.photos[0]?.id;
  const defile = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (defile.current) defile.current.scrollLeft = 0;
  }, [premiere]);
  const ajouter = async (fichier: File | undefined) => {
    if (!fichier) return;
    if (!fichier.type.startsWith('image/')) return onToast('Choisis une photo.');
    setBusy(true);
    try {
      await partager({ chantier: c.id, categorie: 'photo', titre: 'Photo du chantier', reference: '', valide_au: '', a_signer: false, fichier });
      onToast('Photo ajoutée à la fiche.');
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Photo non ajoutée.');
    } finally {
      setBusy(false);
    }
  };
  if (!n && !c.responsable) return null;
  return (
    <div className="fc-photos">
      {n > 0 ? (
        <>
          <div
            ref={defile}
            className="fc-defile"
            onScroll={(e) => {
              const k = Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth));
              setVue(k);
              setVues((v) => Math.max(v, k + 1));
            }}
          >
            {c.photos.map((d, k) => (
              <Photo key={d.id} d={d} charger={k <= vues} />
            ))}
          </div>
          <span className="fc-bulle gauche" aria-label={`Photo ${i + 1} sur ${n}`}>
            <Icon name="camera" size={18} /> {i + 1} / {n}
          </span>
          <button className="fc-bulle droite" onClick={() => onOuvrir(c.photos[i])}>
            Agrandir
          </button>
        </>
      ) : null}
      {c.responsable && (
        <>
          <button className={n ? 'fc-bulle haut' : 'fc-vide'} disabled={busy} onClick={() => champ.current?.click()}>
            <Icon name="camera" size={n ? 18 : 28} /> {busy ? 'Envoi…' : 'Ajouter une photo'}
          </button>
          <input
            ref={champ}
            type="file"
            accept="image/*"
            hidden
            aria-label="Photo du chantier"
            onChange={(e) => {
              void ajouter(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </>
      )}
    </div>
  );
}
