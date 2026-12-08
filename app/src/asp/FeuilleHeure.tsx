/**
 * Heure du début ou de la fin d'une mission : la noter maintenant, la corriger à la main, ou l'effacer.
 * Commune aux missions PN, AP LAM / S9 et au poste dans la chaîne. Une heure tapée tombe au jour le plus proche
 * de la référence : une nuit qui passe minuit reste juste.
 */
import { useState } from 'react';
import { useHorloge } from '../pn/horloge';
import { aHeure } from './deroule';
import { Feuille } from './Fiche';

const deux = (n: number) => String(n).padStart(2, '0');
const hhmm = (t: number) => `${deux(new Date(t).getHours())}:${deux(new Date(t).getMinutes())}`;

export function FeuilleHeure(p: {
  titre: string;
  /** L'heure déjà notée, ou null. */
  t: number | null;
  /** Pour une heure tapée : l'autre heure notée de la mission, sinon maintenant. */
  reference: number | null;
  onClose: () => void;
  /** null : l'heure est effacée. */
  onSave: (t: number | null) => void;
}) {
  const now = useHorloge();
  const [valeur, setValeur] = useState(() => hhmm(p.t ?? Date.now()));
  const t = aHeure(valeur, p.t ?? p.reference ?? now);
  return (
    <Feuille title={p.titre} onClose={p.onClose}>
      <div className="asp-field">
        <label htmlFor="mission-heure">Heure</label>
        <input id="mission-heure" className="cr-heure" type="time" value={valeur} onChange={(e) => setValeur(e.target.value)} />
      </div>
      <button className="ds-btn primary wide" disabled={t === null} onClick={() => t !== null && p.onSave(t)}>
        Enregistrer {valeur}
      </button>
      {p.t === null ? (
        <button className="ds-btn wide" onClick={() => p.onSave(Date.now())}>
          Noter maintenant
        </button>
      ) : (
        <button className="ds-btn text danger" onClick={() => p.onSave(null)}>
          Effacer cette heure
        </button>
      )}
    </Feuille>
  );
}
