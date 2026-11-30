/**
 * Appel des présents, côté agent : quand le chef d'équipe fait l'appel sur le chantier partagé, un bandeau
 * « Présent ? » s'affiche sur tous les écrans de l'appli (le téléphone vibre, si possible) jusqu'à la réponse.
 * L'appli lit le chantier toutes les 30 secondes : l'appel arrive dans la demi-minute si elle est ouverte.
 */
import { useEffect, useRef, useState } from 'react';
import { nomAgent } from '../lib/signature';
import { useHorloge } from '../pn/horloge';
import { monIdentite, RAISON_TEXTE, repondreAppel, usePartages, useSession } from './session';

export function AppelBandeau({ onToast }: { onToast: (t: string) => void }) {
  const session = useSession();
  const { appel } = usePartages();
  const now = useHorloge();
  const [busy, setBusy] = useState(false);
  const vu = useRef<string | null>(null);

  useEffect(() => {
    if (!appel || appel.repondu || vu.current === appel.id) return;
    vu.current = appel.id;
    try {
      navigator.vibrate?.([250, 120, 250]);
    } catch {
      /* pas de vibreur */
    }
  }, [appel]);

  if (!session || !appel || appel.repondu || appel.finLe <= now) return null;
  const heure = new Date(appel.lanceLe).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return (
    <div className="appel-bandeau" role="alertdialog" aria-label="Appel des présents">
      <div>
        <b>Appel de {appel.par}</b>
        <span>
          {session.nom} · {heure}
        </span>
      </div>
      <button
        className="ds-btn primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const raison = await repondreAppel(monIdentite(nomAgent()));
            onToast(raison ? RAISON_TEXTE[raison] : 'Présence envoyée à ton chef d’équipe.');
          } catch {
            onToast('Pas de réseau : réessaie dans un moment.');
          }
          setBusy(false);
        }}
      >
        Présent
      </button>
    </div>
  );
}
