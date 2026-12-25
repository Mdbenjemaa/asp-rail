import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/parts';
import { loadPref, savePref } from '../lib/me';

// Ce guide présente seulement la navigation. Il n'atteste aucune habilitation ni validation de sécurité.
const KEY = 'asp-guide-accueil-v1';
const ETAPES = [
  { titre: 'Ton espace de travail', texte: 'Depuis l’accueil, choisis l’espace correspondant à ta mission du jour. La flèche de retour permet de changer de mission sans quitter l’application.' },
  { titre: 'Les raccourcis du bas', texte: 'La barre de navigation donne accès à l’accueil, la carte, les documents et, si ton entreprise l’a activé, la révision. La carte est uniquement une aide au repérage.' },
  { titre: 'Sur ton téléphone', texte: 'Consulte les documents auxquels tu as accès et prépare tes données avec du réseau avant de partir. Les données déjà disponibles peuvent être consultées hors ligne ; les échanges avec l’entreprise nécessitent une connexion.' },
] as const;

export function GuideAccueil() {
  const [termine, setTermine] = useState(() => loadPref<boolean>(KEY, false) === true);
  const [ouvert, setOuvert] = useState(false);
  const [etape, setEtape] = useState(0);
  const titre = useRef<HTMLHeadingElement>(null);
  const lanceur = useRef<HTMLButtonElement>(null);
  const retourFocus = useRef(false);
  useEffect(() => {
    if (ouvert) titre.current?.focus();
    else if (retourFocus.current) { lanceur.current?.focus(); retourFocus.current = false; }
  }, [ouvert, etape]);
  const fermer = () => { retourFocus.current = true; setOuvert(false); };
  const finir = () => {
    savePref(KEY, true);
    setTermine(true);
    fermer();
  };
  const courant = ETAPES[etape];
  return (
    <section className="ac-guide" aria-label="Guide de prise en main">
      <button ref={lanceur} className="ac-guide-lanceur" type="button" aria-expanded={ouvert} aria-controls="ac-guide-steps" onClick={() => {
        if (ouvert) fermer();
        else { setEtape(0); setOuvert(true); }
      }}>
        <span className="ac-guide-icon"><Icon name="info" size={20} /></span>
        <span><b>{termine ? 'Revoir le guide rapide' : 'Découvrir ASP Rail'}</b><small>{termine ? 'Guide terminé · 3 étapes' : 'Guide rapide · 3 étapes facultatives'}</small></span>
        <Icon name="right" size={18} />
      </button>
      <div id="ac-guide-steps" hidden={!ouvert} className="ac-guide-contenu">
        <div className="ac-guide-progress"><span>Étape {etape + 1} sur {ETAPES.length}</span><progress aria-label="Progression du guide" value={etape + 1} max={ETAPES.length} /></div>
        <h3 ref={titre} tabIndex={-1}>{courant.titre}</h3>
        <p>{courant.texte}</p>
        <div className="ac-guide-actions">
          {etape > 0 && <button className="ds-btn text" type="button" onClick={() => setEtape((n) => n - 1)}>Précédent</button>}
          <button className="ds-btn primary" type="button" onClick={() => etape === ETAPES.length - 1 ? finir() : setEtape((n) => n + 1)}>{etape === ETAPES.length - 1 ? 'Terminer le guide' : 'Suivant'}</button>
        </div>
        <button className="ds-btn text ac-guide-fermer" type="button" onClick={fermer}>Fermer le guide</button>
      </div>
      <p className="ac-guide-statut" role="status">{termine && !ouvert ? 'Guide terminé. Tu peux choisir ta mission.' : ''}</p>
    </section>
  );
}
