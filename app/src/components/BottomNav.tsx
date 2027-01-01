import { Icon } from './parts';
import { SaasBrand } from '../saas/ui';

export type Onglet = 'accueil' | 'carte' | 'calcul' | 'documents' | 'reviser';

const ONGLETS: [Onglet, string, string][] = [
  ['accueil', 'Accueil', 'home'],
  ['carte', 'Carte', 'map'],
  ['calcul', 'Calcul', 'calc'],
  ['documents', 'Documents', 'file'],
  ['reviser', 'Réviser', 'book'],
];

/** 3e onglet selon l'activité : « Calcul » (annonce), « Dérangement » (agent PN), « Urgences » (LAM / S9), « Aléas » (RSO). */
const TROISIEME: Record<'asp' | 'pn' | 'lam' | 'rso', [string, string]> = { asp: ['Calcul', 'calc'], pn: ['Dérangement', 'alert'], lam: ['Urgences', 'alert'], rso: ['Aléas', 'alert'] };

/** Barre du bas, comme les applis du téléphone : cinq onglets, celui ouvert en jaune. */
export function BottomNav({
  tab,
  onTab,
  alerte,
  alerteDocs,
  activite = 'asp',
  sansReviser = false,
}: {
  tab: Onglet;
  onTab: (t: Onglet) => void;
  alerte?: boolean;
  /** Un document demande l'attention (à lire, périmé, à renouveler) : point sur l'onglet Documents. */
  alerteDocs?: string | null;
  activite?: 'asp' | 'pn' | 'lam' | 'rso';
  /** Pas de mémo ni de quiz pour l'entreprise : pas d'onglet « Réviser ». */
  sansReviser?: boolean;
}) {
  const onglets: [Onglet, string, string][] = ONGLETS.filter(([id]) => !(sansReviser && id === 'reviser')).map(([id, label, ic]) =>
    id === 'calcul' ? [id, ...TROISIEME[activite]] : [id, label, ic],
  );
  return (
    <nav className="ds-nav" aria-label="Navigation principale" data-activite={activite} style={{ gridTemplateColumns: onglets.map(([id]) => id === 'calcul' && activite === 'pn' ? 'minmax(0, 1.25fr)' : 'minmax(0, 1fr)').join(' ') }}>
      <div className="terrain-brand"><SaasBrand sub="Espace terrain"/></div>
      {onglets.map(([id, label, ic]) => (
        <button key={id} className="ds-nav-btn" aria-current={tab === id ? 'page' : undefined} onClick={() => onTab(id)}>
          <span className="ds-nav-ico">
            <Icon name={ic} />
            {alerte && id === 'accueil' && <i className="ds-nav-dot" aria-label="Chantier à régler" />}
            {alerteDocs && id === 'documents' && <i className="ds-nav-dot" aria-label={alerteDocs} />}
          </span>
          <span className="ds-nav-txt">{label}</span>
        </button>
      ))}
      <a className="terrain-gestion saas-side-btn" href="#gestion"><Icon name="people" size={20}/><span>Espace professionnel</span></a>
    </nav>
  );
}
