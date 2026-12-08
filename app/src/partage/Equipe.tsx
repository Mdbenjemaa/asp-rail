/**
 * Chef d'équipe, sur un chantier partagé : ses agents (sur le chantier, mission ouverte, en poste depuis…, mission
 * finie ; où ; vus il y a…) et un bouton pour appeler chacun au téléphone.
 */
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../components/parts';
import { useHorloge } from '../pn/horloge';
import { ACTIVITE_LABEL, depuis } from './donnees';
import { etatMembre, hm } from './presence';
import { lireEquipe, monAppareil, RAISON_TEXTE, type Equipe as EquipeT } from './session';

const LECTURE_MS = 15_000;
/** Sans nouvelle depuis 6 minutes : appli fermée ou pas de réseau (le téléphone donne signe de vie toutes les 2 min). */
const SILENCE_MS = 6 * 60_000;
const tel = (x: string) => `tel:${x.replace(/[^0-9+]/g, '')}`;

export function Equipe() {
  const [eq, setEq] = useState<EquipeT | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [journal, setJournal] = useState(false);
  const now = useHorloge();
  const moi = monAppareil();

  const charger = useCallback(async () => {
    try {
      const r = await lireEquipe();
      if (r.equipe) {
        setEq(r.equipe);
        setErreur(null);
      } else if (r.raison) setErreur(RAISON_TEXTE[r.raison]);
    } catch {
      setErreur('Pas de réseau : la liste est celle de la dernière lecture.');
    }
  }, []);
  useEffect(() => {
    void Promise.resolve().then(charger);
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void charger();
    }, LECTURE_MS);
    return () => clearInterval(t);
  }, [charger]);

  const membres = eq?.membres ?? [];
  const enPoste = membres.filter((m) => m.niveau === 'en-place').length;

  return (
    <section className="eq" aria-label="Mon équipe">
      <div className="eq-tete">
        <h3>Mon équipe</h3>
        <span>
          {eq ? `${membres.length} sur le chantier · ${enPoste} en poste` : 'Lecture…'}
        </span>
      </div>

      <ul className="eq-liste">
        {eq && !membres.length && <li className="ds-hint">Personne n’a encore rejoint ce chantier avec l’appli.</li>}
        {membres.map((m) => {
          const muet = now - m.maj > SILENCE_MS;
          return (
            <li key={m.appareil} className={`eq-membre ${m.niveau} ${muet ? 'muet' : ''}`}>
              <span className="eq-pastille" aria-hidden />
              <div className="eq-texte">
                <b>
                  {m.nom || 'Sans nom'}
                  {m.appareil === moi ? ' (moi)' : ''}
                </b>
                <span className="eq-etat">{etatMembre(m)}</span>
                {m.titre && (
                  <small>
                    {m.activite ? `${ACTIVITE_LABEL[m.activite]} · ` : ''}
                    {m.titre}
                    {m.etat && m.niveau !== 'aucune' ? ` · ${m.etat}` : ''}
                  </small>
                )}
                {m.details[0] && <small>{m.details.slice(0, 2).join(' · ')}</small>}
                <small className={muet ? 'eq-muet' : ''}>
                  {muet ? `Pas de nouvelles depuis ${depuis(m.maj, now).replace(/^il y a /, '')}` : `Vu ${depuis(m.maj, now)}`}
                  {m.entreprise ? ` · ${m.entreprise}` : ''}
                </small>
              </div>
              {m.tel && m.appareil !== moi && (
                <a className="ds-btn primary eq-appeler" href={tel(m.tel)} aria-label={`Appeler ${m.nom || 'l’agent'}`}>
                  <Icon name="phone" size={18} />
                </a>
              )}
            </li>
          );
        })}
      </ul>

      {eq && eq.journal.length > 0 && (
        <>
          <button className="ds-btn text eq-journal-btn" aria-expanded={journal} onClick={() => setJournal(!journal)}>
            {journal ? 'Masquer l’historique' : `Historique du chantier (${eq.journal.length})`}
          </button>
          {journal && (
            <ol className="eq-journal">
              {eq.journal.map((j, i) => (
                <li key={i}>
                  <time>{hm(j.t)}</time>
                  <span>
                    <b>{j.nom || 'Sans nom'}</b> · {j.etat}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
      {erreur && <p className="ds-hint error">{erreur}</p>}
    </section>
  );
}
