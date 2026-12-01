/**
 * Recaler le PK sur un panneau PK : l'agent, devant le panneau, tape le PK écrit dessus. L'écart mesuré corrige
 * les PK de l'appli autour de ce point, sur ce téléphone (voir lib/recalage).
 */
import { useState, useSyncExternalStore } from 'react';
import type { LinePoint } from '../lib/data';
import { fmtLine, fmtPk } from '../lib/format';
import type { LonLat } from '../lib/geo';
import { parsePk } from '../lib/pk';
import {
  abonnerRecalages,
  ajouterRecalage,
  estPerime,
  PORTEE_KM,
  recalages,
  reperesAutour,
  revisionRecalages,
  supprimerRecalage,
  texteEcart,
  verifierRecalage,
} from '../lib/recalage';
import { Modal } from './Sheets';

const quand = (t: number) =>
  new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(' ', ' à ');

export function RecalageSheet(p: {
  code: string;
  /** PK estimé par l'appli à la position GPS, avant recalage (km). */
  pkAppli: number;
  /** PK affiché (km). */
  pkAffiche: number;
  precision: number;
  lonlat: LonLat;
  /** Points de la ligne (PN, gares, ponts… aux PK officiels) : la correction s'arrête au plus proche. */
  points: LinePoint[] | null;
  /** Position placée à la main sur la carte : pas de recalage. */
  manuel: boolean;
  onFait: (texte: string) => void;
  /** Un recalage supprimé : le PK affiché est à recalculer. */
  onSupprime: () => void;
  onClose: () => void;
}) {
  useSyncExternalStore(abonnerRecalages, revisionRecalages);
  const [km, setKm] = useState('');
  const [m, setM] = useState('');
  const kmClean = km.trim();
  const decimal = /[.,]/.test(kmClean);
  const saisie = kmClean ? (!decimal && m.trim() ? `${kmClean}+${m.trim().padStart(3, '0')}` : kmClean) : '';
  const pkPanneau = saisie ? parsePk(saisie) : null;
  const verif = verifierRecalage(p.pkAppli, pkPanneau, p.precision);
  // Écart avec ce que l'agent voit à l'écran (déjà corrigé si un panneau voisin a servi).
  const ecartVu = pkPanneau === null ? 0 : pkPanneau - p.pkAffiche;
  const base = Math.round(p.pkAffiche * 10) / 10;
  const propositions = [-3, -2, -1, 0, 1, 2, 3].map((d) => Math.round((base + d / 10) * 10) / 10).filter((v) => v >= 0 || p.pkAffiche < 0);
  const surLigne = recalages().filter((r) => r.code === p.code);

  const choisir = (v: number) => {
    const t = fmtPk(v).split('+');
    setKm(t[0]);
    setM(t[1]);
  };

  const enregistrer = () => {
    if (!('ecart' in verif) || pkPanneau === null) return;
    const { avant, apres } = reperesAutour((p.points ?? []).map((pt) => ({ pk: pt[0], type: pt[1] })), p.pkAppli, verif.ecart);
    ajouterRecalage({ code: p.code, pkAppli: p.pkAppli, pkPanneau, avant, apres, lonlat: p.lonlat, precision: p.precision });
    p.onFait(
      `PK recalé sur le panneau ${fmtPk(pkPanneau)} (l’appli était ${texteEcart(ecartVu)}). Correction appliquée autour, jusqu’au PN, à la gare ou au pont le plus proche (${PORTEE_KM} km au plus).`,
    );
  };

  return (
    <Modal title="Recaler sur un panneau PK" onClose={p.onClose}>
      {p.manuel ? (
        <p className="recal-info">
          Le recalage se fait avec la position GPS, devant le panneau. Touche « Me repérer », puis reviens ici.
        </p>
      ) : (
        <>
          <p className="recal-info">
            Tu es devant un panneau PK ? Tape le PK écrit dessus : l’appli corrige ses PK autour de ce point, sur ce téléphone.
          </p>
          <div className="recal-appli">
            <span>L’appli indique ici</span>
            <b>PK {fmtPk(p.pkAffiche)}</b>
            <small>
              Ligne {fmtLine(p.code)} · GPS ± {Math.max(1, Math.round(p.precision))} m
            </small>
          </div>
          <div className="field-label">PK écrit sur le panneau</div>
          <div className="recal-chips" role="group" aria-label="PK du panneau">
            {propositions.map((v) => (
              <button key={v} type="button" className={`chip ${pkPanneau !== null && Math.abs(pkPanneau - v) < 0.0005 ? 'on' : ''}`} onClick={() => choisir(v)}>
                {fmtPk(v)}
              </button>
            ))}
          </div>
          <form
            className="pk-form recal-form"
            onSubmit={(e) => {
              e.preventDefault();
              enregistrer();
            }}
          >
            <label htmlFor="recal-km">Ou tape-le</label>
            <input
              id="recal-km"
              className="pk-km"
              value={km}
              onChange={(e) => setKm(e.target.value.replace(/[^\d.,-]/g, ''))}
              inputMode="decimal"
              placeholder="28"
              aria-label="Kilomètres du panneau"
              autoComplete="off"
            />
            <span className="pk-plus" aria-hidden="true">
              +
            </span>
            <input
              className="pk-m"
              value={m}
              onChange={(e) => setM(e.target.value.replace(/\D/g, '').slice(0, 3))}
              inputMode="numeric"
              placeholder="400"
              aria-label="Mètres du panneau"
              autoComplete="off"
              disabled={decimal}
            />
          </form>
          {saisie && (
            <p className={`recal-ecart ${'erreur' in verif ? 'err' : ''}`} role="status">
              {'erreur' in verif ? verif.erreur : `L’appli est ${texteEcart(ecartVu)} sur ce panneau.`}
            </p>
          )}
          {!saisie && p.precision > 20 && p.precision <= 50 && (
            <p className="recal-ecart err">GPS moyen (± {Math.round(p.precision)} m) : rapproche-toi du panneau et attends quelques secondes.</p>
          )}
          <button className="btn primary wide" disabled={!('ecart' in verif)} onClick={enregistrer}>
            Recaler ici
          </button>
        </>
      )}

      {surLigne.length > 0 && (
        <>
          <div className="field-label">Recalages sur la ligne {fmtLine(p.code)}</div>
          <ul className="recal-liste" aria-label="Recalages sur cette ligne">
            {surLigne.map((r) => (
              <li key={r.id}>
                <span>
                  <b>Panneau PK {fmtPk(r.pkPanneau)}</b>
                  <small>
                    {estPerime(r) ? 'Fait sur d’anciennes données : ne s’applique plus' : `Appli ${texteEcart(r.pkPanneau - r.pkAppli)}`} · {quand(r.le)}
                  </small>
                </span>
                <button className="btn btn-small btn-ghost" onClick={() => {
                    supprimerRecalage(r.id);
                    p.onSupprime();
                  }} aria-label={`Supprimer le recalage du panneau PK ${fmtPk(r.pkPanneau)}`}>
                  Supprimer
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="disclaimer">
        Sur ce téléphone seulement. Aide au repérage : le panneau sur le terrain fait toujours foi.
      </p>
    </Modal>
  );
}
