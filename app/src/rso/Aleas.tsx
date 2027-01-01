/** Fiches réflexes RSO (3e onglet « Aléas ») : ce qu'on fait tout de suite, dans l'ordre, et la note au journal de la mission. */
import { useState } from 'react';
import { Icon } from '../components/parts';
import { useModules } from '../access/entreprise';
import type { Ctx } from '../asp/contexte';
import { Ecran, Ligne, Section } from '../asp/kit';
import { EtapesReflexe } from '../asp/Reflexe';
import { dApres } from '../lib/references';
import { ALEAS_RSO, type FicheAlea } from './aleas';
import { ajouterEvenement, enregistrerMissionRso, heure, missionRsoParId, titreMissionRso } from './mission';

export function AleasRso(p: { ctx: Ctx; missionId?: string; onglet?: boolean; hidden?: boolean }) {
  const modules = useModules();
  const [fiche, setFiche] = useState<FicheAlea | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const mission = p.missionId ? missionRsoParId(p.missionId) : null;
  const ouvrir = (f: FicheAlea | null) => {
    setFiche(f);
    setNote(null);
  };

  const liste = (
    <>
      <div className="ds-alert stop" style={{ marginBottom: 12 }}>
        <Icon name="alert" size={22} />
        <span>
          <b>Danger grave et imminent : fais cesser les travaux</b>
          Seul l’organisateur autorise la reprise.
        </span>
      </div>
      <p className="ux-tab-note">Sélectionne la fiche correspondant à ta situation pour afficher le détail.</p>
      <Section title="Danger">
        {ALEAS_RSO.filter((f) => f.genre === 'danger').map((f) => (
          <Ligne key={f.id} icon="alert" badgeClass="stop" title={f.titre} onClick={() => ouvrir(f)} />
        ))}
      </Section>
      <Section title="Écarts à l’ISF">
        {ALEAS_RSO.filter((f) => f.genre === 'ecart').map((f) => (
          <Ligne key={f.id} icon="info" title={f.titre} onClick={() => ouvrir(f)} />
        ))}
      </Section>
    </>
  );

  const detail = fiche && (
    <>
      <section className={`ds-verdict ${fiche.genre === 'danger' ? 'fermeture' : 'ouverture'}`} aria-label="Fiche réflexe">
        <span className="ds-tag">{fiche.genre === 'danger' ? 'Danger' : 'Écart'}</span>
        <h2>{fiche.titre}</h2>
      </section>
      <h3 className="ds-section-title">Ce que tu fais</h3>
      <EtapesReflexe etapes={fiche.etapes} />
      {fiche.note && <p className="ds-hint">{fiche.note}</p>}
      {mission && !note && (
        <button
          className="ds-btn primary wide"
          style={{ marginTop: 12 }}
          onClick={() => {
            const next = ajouterEvenement(mission, `${fiche.genre === 'danger' ? 'Danger' : 'Écart'} : ${fiche.titre.charAt(0).toLowerCase()}${fiche.titre.slice(1)}`, 'alea');
            enregistrerMissionRso(next);
            const t = next.journal.at(-1)!.t;
            setNote(heure(t));
            p.ctx.onToast(`Noté au journal de ${titreMissionRso(mission)} à ${heure(t)}.`);
          }}
        >
          Noter au journal de la mission
        </button>
      )}
      {note && <p className="ds-hint">Noté au journal à {note}.</p>}
      {modules.memo && (
        <button className="ds-btn text" onClick={() => p.ctx.open({ k: 'memo', banque: 'rso', section: 'rso-aleas' })}>
          Mémo : la gestion des aléas
        </button>
      )}
    </>
  );

  if (p.onglet) {
    return (
      <main className="ds-page" aria-label="Aléas">
        <header className="ds-page-head">
          <div>
            <h1>Aléas</h1>
            <p>Les fiches réflexes du RSO, dans l’ordre.</p>
          </div>
        </header>
        {fiche ? (
          <>
            <button className="ds-btn text ux-retour-fiche" style={{ marginBottom: 8 }} onClick={() => ouvrir(null)}>
              ← Toutes les fiches
            </button>
            {detail}
          </>
        ) : (
          liste
        )}
        <p className="ds-foot">{dApres('rso')}. L’ISF et l’organisateur du chantier priment.</p>
      </main>
    );
  }
  return (
    <Ecran label="Aléas" title={fiche ? fiche.titre : 'Aléas et écarts'} onBack={fiche ? () => ouvrir(null) : p.ctx.back} hidden={p.hidden}>
      {fiche ? detail : liste}
    </Ecran>
  );
}
