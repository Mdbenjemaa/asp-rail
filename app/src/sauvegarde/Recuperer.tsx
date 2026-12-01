/** Accueil, sur un nouveau téléphone : les missions en cours sauvegardées pour ce code, à récupérer d'un toucher. */
import { useEffect, useState } from 'react';
import { Icon } from '../components/parts';
import { aRecuperer, recuperer, type Sauvegarde } from './sauvegarde';

/** Une seule demande au serveur par ouverture de l'appli. */
let dejaDemande = false;

export function RecupererMissions({ onToast }: { onToast: (t: string) => void }) {
  const [liste, setListe] = useState<Sauvegarde[]>([]);
  useEffect(() => {
    if (dejaDemande || !navigator.onLine) return;
    dejaDemande = true;
    let fini = false;
    aRecuperer().then(
      (l) => !fini && setListe(l),
      () => undefined,
    );
    return () => {
      fini = true;
    };
  }, []);
  if (!liste.length) return null;
  const n = liste.length;
  return (
    <div className="ds-alert info recup-bandeau" role="note" aria-label="Missions sauvegardées">
      <Icon name="info" size={22} />
      <span>
        <b>Missions sauvegardées</b>
        {n} mission{n > 1 ? 's' : ''} en cours pour ton code {n > 1 ? 'ne sont' : 'n’est'} pas sur ce téléphone : {liste.map((s) => s.titre).join(', ')}.
        <button
          className="ds-btn primary"
          onClick={() => {
            const k = recuperer(liste);
            setListe([]);
            onToast(`${k} mission${k > 1 ? 's' : ''} récupérée${k > 1 ? 's' : ''} sur ce téléphone.`);
          }}
        >
          Récupérer
        </button>
      </span>
    </div>
  );
}
