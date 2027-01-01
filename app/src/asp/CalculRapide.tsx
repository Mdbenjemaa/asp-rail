/** Calcul rapide : délai d'annonce (DD + MS) et distance d'annonce, plus le tableau complet des distances. */
import { useState } from 'react';
import { calculAnnonce, LIMITE_ORDINAIRE, RESTRICTION_TGV, VITESSE_MAX_CALCUL } from './rules';
import { Pastilles } from './kit';
import { Bloc, Nombre } from './ui';

const VITESSES: [number, string][] = [40, 60, 80, 100, 120, 140, 160, 200, 220].map((v) => [v, String(v)]);
const DELAIS = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60];
const LIGNES_TABLEAU = Array.from({ length: (VITESSE_MAX_CALCUL - 30) / 10 + 1 }, (_, i) => 30 + i * 10);

/** Onglet « Calcul » : le résultat en haut, les réglages dessous, puis le tableau. */
export function CalculRapide() {
  const [v, setV] = useState<number | null>(160);
  const [dd, setDd] = useState<number | null>(5);
  const [ms, setMs] = useState<number>(5);
  const base = dd === null ? null : dd + ms;
  const calcul = v !== null && base !== null ? calculAnnonce(v, base) : null;
  const da = calcul?.da ?? null;
  const dist = calcul?.distance ?? null;
  return (
    <div className="ds-page" role="region" aria-label="Calcul rapide">
      <header className="ds-page-head">
        <div>
          <h1>Calcul rapide</h1>
          <p>Vitesse et délai → distance d’annonce</p>
        </div>
      </header>

      <div className="ds-hero ds-calc" aria-live="polite" aria-atomic="true">
        <div className="ds-calc-main">
          <span className="ds-tag">Distance d’annonce</span>
          <span className="ds-calc-num">
            <b>{dist ?? '—'}</b> m
          </span>
        </div>
        <div className="ds-formula">
          <span>
            Vitesse<b>{v ?? '—'} km/h</b>
          </span>
          <i>·</i>
          <span>
            Délai d’annonce<b>{da ?? '—'} s</b>
          </span>
        </div>
        {v !== null && v > LIMITE_ORDINAIRE && v <= VITESSE_MAX_CALCUL && <p role="alert" className="ds-pa-note">{RESTRICTION_TGV}</p>}
        {da !== null && da !== base && <p className="ds-pa-note">Délai porté à {da} s pour cette vitesse.</p>}
        {v !== null && v > VITESSE_MAX_CALCUL ? (
          <p role="alert" className="ds-pa-note">Calcul non couvert au-delà de {VITESSE_MAX_CALCUL} km/h.</p>
        ) : da !== null && v !== null ? (
          <p className="ds-hint">
            {v} km/h ÷ 3,6 × {da} s = {(Math.round((v / 3.6) * da * 10) / 10).toLocaleString('fr-FR')} m, arrondi à la dizaine supérieure.
          </p>
        ) : <p className="ds-hint">Indique une vitesse positive et un délai.</p>}
      </div>

      <p className="ux-calcul-rappel">Aide à la préparation uniquement : vérifie les valeurs avec les documents et consignes applicables.</p>
      <section className="ux-calcul-parametres" aria-label="Paramètres du calcul">
        <h2 className="ux-tab-titre">Paramètres du calcul</h2>
        <p className="ux-tab-note">Modifie une valeur : le résultat se met à jour immédiatement.</p>
        <h3 className="ds-section-title">Vitesse maximale (km/h)</h3>
        <Pastilles scroll label="Vitesse maximale" value={v} options={VITESSES} onChange={setV} />
        <div className="ds-fields" style={{ marginTop: 10 }}>
          <Nombre label="Autre vitesse" unit="km/h" value={v} onChange={setV} />
        </div>
        <h3 className="ds-section-title">Délai de dégagement</h3>
        <Pastilles
          label="Délai de dégagement"
          value={dd}
          options={[
            [0, 'Nul'],
            [5, '5 s'],
            [10, '10 s'],
            [15, '15 s'],
            [20, '20 s'],
          ]}
          onChange={setDd}
        />
        <h3 className="ds-section-title">Marge de sécurité</h3>
        <Pastilles
          label="Marge de sécurité"
          value={ms}
          options={[
            [5, '5 s'],
            [10, '10 s'],
            [15, '15 s'],
          ]}
          onChange={setMs}
        />
      </section>
      <h2 className="ds-section-title">Tableau des distances (m)</h2>
      <Bloc>
        <p className="muted small">{RESTRICTION_TGV} Le tiret indique un délai non applicable. Fais glisser le tableau.</p>
        <div className="asp-table-wrap" tabIndex={0} role="region" aria-label="Tableau des distances, défilement horizontal">
          <table className="asp-table">
            <thead>
              <tr>
                <th scope="col">km/h</th>
                {DELAIS.map((d) => (
                  <th scope="col" key={d} className={d === da ? 'on' : ''}>
                    {d} s
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {LIGNES_TABLEAU.map((s) => (
                <tr key={s} className={s === v ? 'on' : ''}>
                  <th scope="row">{s}</th>
                  {DELAIS.map((d) => {
                    const valeur = calculAnnonce(s, d);
                    const applicable = valeur?.da === d;
                    return (
                      <td key={d} className={s === v && d === da ? 'hit' : ''} aria-label={applicable ? undefined : 'Délai non applicable'}>
                        {applicable ? valeur.distance : '—'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">
          Au-delà de 160 km/h, le calcul retient au moins 10 s. Consulte les prescriptions applicables à l’outillage et au chantier.
        </p>
      </Bloc>
    </div>
  );
}
