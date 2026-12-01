/** Bandeau du mode démo : rappelle que tout est fictif, et permet d'en sortir. */
import { Icon } from '../components/parts';
import { quitterDemo } from './demo';

export function BandeauDemo() {
  return (
    <div className="ds-alert info demo-bandeau" role="note">
      <Icon name="info" size={22} />
      <span>
        <b>Mode démo</b>
        Chantier, missions et équipe fictifs : rien n’est envoyé.
      </span>
      <button
        className="ds-btn text"
        onClick={() => {
          if (window.confirm('Quitter la démo ? Les données fictives sont retirées de ce téléphone.')) void quitterDemo();
        }}
      >
        Quitter
      </button>
    </div>
  );
}
