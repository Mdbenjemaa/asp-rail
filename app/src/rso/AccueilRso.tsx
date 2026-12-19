/** Accueil en activité « RSO » : ma mission du jour et la prochaine chose à faire, aléas, mémo et quiz, mes missions. */
import { Icon } from '../components/parts';
import { useModules } from '../access/entreprise';
import type { Ctx } from '../asp/contexte';
import type { Direct, EtatDirect } from '../asp/direct';
import { CaseMemo, CaseOu, CaseQuiz, QuestionDuJour } from '../asp/Widgets';
import { REGLES_RSO } from './memo';
import { arfsEnCours, heure, missionRsoDuJour, nomPhase, prochaine, titreMissionRso, useMissionsRso } from './mission';
import { ListeMissionsRso } from './MissionRsoScreen';

export function AccueilRso(p: { ctx: Ctx; direct: { etat: EtatDirect; pos: Direct | null }; onNew: () => void; onWhere: () => void }) {
  const modules = useModules();
  const list = useMissionsRso();
  const m = missionRsoDuJour(list);
  const autres = list.filter((x) => x.id !== m?.id);
  const suite = m ? prochaine(m) : null;
  const enCours = m ? arfsEnCours(m).length : 0;
  return (
    <>
      {m && suite ? (
        <section className="ds-hero" aria-label="Ma mission RSO">
          <div className="ds-hero-top">
            <span className="ds-tag">{m.fin ? `Mission terminée à ${heure(m.fin)}` : m.debut ? `En mission depuis ${heure(m.debut)}` : 'Mission prête'}</span>
            <span className={`ds-status ${m.fin ? 'ok' : 'todo'}`}>{m.fin ? 'Terminée' : m.debut ? 'En cours' : 'À commencer'}</span>
          </div>
          <h2>{titreMissionRso(m)}</h2>
          <div className="ds-hero-sub">
            {m.phases.map((x, k) => nomPhase(x, k)).join(' · ')}
            {m.rces.length ? ` · ${m.rces.length} RCE` : ''}
            {enCours ? ` · ${enCours} ARF en cours` : ''}
          </div>
          {!m.fin && (
            <div className="ds-next compact">
              <span className="ds-tag">À faire maintenant</span>
              <b className="ds-next-texte">{suite.titre}</b>
            </div>
          )}
          <div className="ds-hero-actions">
            <button className="ds-btn primary" onClick={() => p.ctx.open({ k: 'rso-mission', id: m.id })} aria-label={m.fin ? 'Voir la mission' : 'Continuer la mission'}>
              {m.fin ? 'Voir la mission' : 'Continuer'}
            </button>
            {m.lieu.ligne && m.lieu.pkDebut !== null && (
              <button className="ds-btn" onClick={() => p.ctx.onGoPk(m.lieu.ligne!, m.lieu.pkDebut!)} aria-label="Voir sur la carte">
                <Icon name="map" size={20} />
                Carte
              </button>
            )}
          </div>
        </section>
      ) : (
        <section className="ds-card ds-empty" aria-label="Première mission RSO">
          <div className="ds-empty-art">
            <Icon name="people" size={48} />
          </div>
          <h2>Prépare ta mission</h2>
          <p>Recopie l’ISF : ses phases et ses mesures par voie. L’appli suit tes attestations (AVIC, AMHT, AAN) et calcule les limites de chaque ARF.</p>
          <button className="ds-btn primary big wide" onClick={p.onNew}>
            <Icon name="plus" size={22} />
            Nouvelle mission RSO
          </button>
        </section>
      )}
      {m && (
        <button className="ds-btn wide ds-new" onClick={p.onNew}>
          <Icon name="plus" size={22} />
          Nouvelle mission RSO
        </button>
      )}
      <button className="ds-btn wide ds-new danger-tonal" onClick={() => p.ctx.open({ k: 'rso-aleas', id: m && !m.fin ? m.id : undefined })}>
        <Icon name="alert" size={20} />
        Écart ou danger ? Fiches réflexes
      </button>

      <h2 className="ds-section-title">En direct</h2>
      <div className="ds-grid">
        <CaseOu etat={p.direct.etat} pos={p.direct.pos} onClick={p.onWhere} />
        {modules.memo && <CaseMemo regles={REGLES_RSO} titre="Mémo RSO" onClick={() => p.ctx.open({ k: 'memo', banque: 'rso' })} />}
        {modules.quiz && <CaseQuiz banque="rso" onClick={() => p.ctx.open({ k: 'quiz', banque: 'rso' })} />}
      </div>
      {modules.quiz && <QuestionDuJour banque="rso" onQuiz={() => p.ctx.open({ k: 'quiz', banque: 'rso' })} />}

      {autres.length > 0 && (
        <>
          <h2 className="ds-section-title">
            <span>Mes missions RSO</span>
            {autres.length > 3 && (
              <button className="ds-btn text" onClick={() => p.ctx.open({ k: 'rso-missions' })}>
                Voir tout ({list.length})
              </button>
            )}
          </h2>
          <ListeMissionsRso list={autres.slice(0, 3)} ctx={p.ctx} />
        </>
      )}
      <p className="ds-foot">
        Aide à la mission, d’après le programme de formation RSO : l’ISF, la CSF et les attestations écrites priment. Les missions restent sur ce téléphone.
      </p>
    </>
  );
}
