/**
 * Étapes d'une fiche réflexe en lecture rapide : d'abord les mots-clés, en gros, pour agir vite ; le détail de chaque
 * étape s'affiche d'un toucher (choix gardé sur le téléphone).
 */
import { useState } from 'react';
import { loadPref, savePref } from '../lib/me';

export interface Etape {
  /** Ce qu'on fait, en quelques mots. */
  cle: string;
  /** La phrase complète du support. */
  detail?: string;
}

const PREF = 'asp-lecture-complete';

export function EtapesReflexe({ etapes }: { etapes: Etape[] }) {
  const [complet, setComplet] = useState(() => loadPref(PREF, false));
  const avecDetail = etapes.some((e) => e.detail && e.detail !== e.cle);
  return (
    <>
      <ol className={`ds-steps ds-reflexe ${complet ? 'complet' : ''}`}>
        {etapes.map((e) => (
          <li key={`${e.cle}|${e.detail ?? ''}`}>
            <b className="ds-cle">{e.cle}</b>
            {complet && e.detail && e.detail !== e.cle && <span className="ds-detail">{e.detail}</span>}
          </li>
        ))}
      </ol>
      {avecDetail && (
        <button
          className="ds-btn text"
          aria-pressed={complet}
          onClick={() => {
            setComplet(!complet);
            savePref(PREF, !complet);
          }}
        >
          {complet ? 'Lecture rapide : les mots-clés seulement' : 'Tout lire : le détail de chaque étape'}
        </button>
      )}
    </>
  );
}
