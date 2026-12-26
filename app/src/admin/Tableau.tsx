/**
 * Onglet « Aujourd'hui » : combien d'agents en poste, sur les chantiers, en ligne ; ce qu'il faut regarder
 * (agent sans nouvelles, fin proche) ; les chantiers ouverts ; ce qui s'est passé.
 */
import { useState } from 'react';
import { Icon } from '../components/parts';
import { SaasStatusBar } from '../saas/ui';
import { NIVEAU_TEXTE } from '../partage/presence';
import { heure, jourHeure, TEINTE_NIVEAU } from './commun';
import { Pastille } from './Pastille';
import { ouverte, presencesActuelles, resumer, type DonneesAdmin } from './donnees';

export type Aller = (o: { onglet: 'agents' | 'chantiers' | 'materiel'; id?: string; creer?: boolean; agent?: string; equipes?: string; docs?: string }) => void;

export function Tableau({ d, now, aller }: { d: DonneesAdmin; now: number; aller: Aller }) {
  const [tout, setTout] = useState(false);
  const r = resumer(d, now);
  const pres = presencesActuelles(d, now);
  const ouvertes = d.sessions.filter((s) => ouverte(s, now));
  const nomSession = new Map(d.sessions.map((s) => [s.id, s.nom]));
  const jour = d.journal.filter((j) => now - Date.parse(j.t) < 24 * 3600_000);
  const vus = tout ? jour.slice(0, 80) : jour.slice(0, 12);

  return (
    <div className="adm-page adm-dashboard">
      <div className="adm-dashboard-title">
        <div><p className="saas-kicker">Pilotage opérationnel</p><h2>Vue d’ensemble</h2><p>{new Date(now).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'})} · données relues toutes les 30 s</p></div>
        <span className="adm-live"><i/> Dernière synchronisation : {heure(new Date(d.lu).toISOString())}</span>
      </div>
      <div className="adm-chiffres" role="list" aria-label="En ce moment">
        <button role="listitem" className="adm-chiffre vert" onClick={() => aller({ onglet: 'agents' })}>
          <b>{r.enPoste}</b>
          <span>En poste</span>
        </button>
        <button role="listitem" className="adm-chiffre bleu" onClick={() => aller({ onglet: 'agents' })}>
          <b>{r.surChantier}</b>
          <span>Sur les chantiers</span>
        </button>
        <button role="listitem" className="adm-chiffre" onClick={() => aller({ onglet: 'agents' })}>
          <b>{r.enLigne}</b>
          <span>En ligne</span>
        </button>
        <button role="listitem" className="adm-chiffre" onClick={() => aller({ onglet: 'chantiers' })}>
          <b>{r.chantiersOuverts}</b>
          <span>Chantiers ouverts</span>
        </button>
      </div>

      <div className="adm-dashboard-grid"><div className="adm-dashboard-main">

      <h2 className="ds-section-title">
        Chantiers ouverts
        <button className="ds-btn text" onClick={() => aller({ onglet: 'chantiers', creer: true })}>
          + Nouveau
        </button>
      </h2>
      {!ouvertes.length ? (
        <p className="adm-vide">Aucun chantier partagé ouvert. Crée-en un pour suivre la présence de tes agents.</p>
      ) : (
        <div className="ds-list">
          {ouvertes.map((s) => {
            const p = pres.filter((x) => x.session_id === s.id);
            const enPoste = p.filter((x) => x.niveau === 'en-place').length;
            return (
              <button key={s.id} className="ds-row" onClick={() => aller({ onglet: 'chantiers', id: s.id })}>
                <span className="ds-row-ico navy">
                  <Icon name="people" size={20} />
                </span>
                <span className="ds-row-txt">
                  <b>{s.nom}</b>
                  <small>
                    {p.length ? `${p.length} sur place · ${enPoste} en poste` : 'Personne n’a encore rejoint'}
                  </small>
                </span>
                <span className="ds-row-end">
                  <Icon name="right" size={20} />
                </span>
              </button>
            );
          })}
        </div>
      )}

      {pres.length > 0 && (
        <>
          <h2 className="ds-section-title">Sur le terrain</h2>
          <div className="ds-list">
            {[...pres]
              .sort((a, b) => ['en-place', 'attente', 'aucune', 'fini'].indexOf(a.niveau) - ['en-place', 'attente', 'aucune', 'fini'].indexOf(b.niveau) || a.nom.localeCompare(b.nom))
              .map((p) => (
                <button key={p.id} className="ds-row" onClick={() => aller({ onglet: 'chantiers', id: p.session_id })}>
                  <Pastille t={TEINTE_NIVEAU[p.niveau]}>{NIVEAU_TEXTE[p.niveau]}</Pastille>
                  <span className="ds-row-txt">
                    <b>{p.nom || 'Sans nom'}</b>
                    <small>
                      {p.niveau === 'en-place' && p.en_poste_depuis ? `depuis ${heure(p.en_poste_depuis)} · ` : ''}
                      {p.titre ? `${p.titre} · ` : ''}
                      {nomSession.get(p.session_id)}
                    </small>
                  </span>
                </button>
              ))}
          </div>
        </>
      )}

      </div><aside className="adm-dashboard-secondary">
      <section className="adm-dash-panel" aria-label="Répartition des présences"><h2 className="ds-section-title">Présences déclarées</h2><p className="saas-subtitle">Répartition des états visibles, pas un effectif prévisionnel.</p>
        <SaasStatusBar label="Répartition des présences" rows={[{label:'En poste',count:pres.filter(p=>p.niveau==='en-place').length,color:'green'},{label:'En attente',count:pres.filter(p=>p.niveau==='attente').length,color:'amber'},{label:'Sans mission',count:pres.filter(p=>p.niveau==='aucune').length,color:'grey'},{label:'Mission finie',count:pres.filter(p=>p.niveau==='fini').length,color:'blue'}]}/>
      </section>
      <section className="adm-dash-panel" aria-label="Alertes opérationnelles">      {r.alertes.length > 0 ? (
        <>
          <h2 className="ds-section-title">À surveiller</h2>
          <ul className="adm-alertes">
            {r.alertes.map((a, i) => (
              <li key={i} className={a.niveau === 1 ? 'urgent' : ''}>
                <button onClick={() => (a.session ? aller({ onglet: 'chantiers', id: a.session }) : a.code ? aller({ onglet: 'agents', id: a.code }) : a.materiel ? aller({ onglet: 'materiel', id: a.materiel }) : a.equipe ? aller({ onglet: 'agents', equipes: a.equipe }) : a.docChantier ? aller({ onglet: 'chantiers', docs: a.docChantier }) : undefined)}>
                  <Icon name={a.niveau === 1 ? 'alert' : 'clock'} size={20} />
                  <span>{a.texte}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : <><h2 className="ds-section-title">À surveiller</h2><p className="adm-vide">Aucune alerte remontée pour le moment.</p></>}
</section>
      <section className="adm-dash-panel">
      <h2 className="ds-section-title">Dernières 24 heures</h2>
      {!jour.length ? (
        <p className="adm-vide">Rien pour le moment : les arrivées sur les chantiers, ouvertures de mission et prises de poste s’afficheront ici.</p>
      ) : (
        <>
          <ol className="adm-journal">
            {vus.map((j) => (
              <li key={j.id}>
                <time>{jourHeure(j.t, now)}</time>
                <span>
                  <b>{j.nom || 'Sans nom'}</b> · {j.etat}
                  <small>{nomSession.get(j.session_id)}</small>
                </span>
              </li>
            ))}
          </ol>
          {jour.length > 12 && (
            <button className="ds-btn text" onClick={() => setTout(!tout)}>
              {tout ? 'Moins' : `Tout voir (${jour.length})`}
            </button>
          )}
        </>
      )}

      </section></aside></div>
      <div className="adm-raccourcis">
        <button className="ds-btn primary" onClick={() => aller({ onglet: 'agents', creer: true })}>
          <Icon name="plus" size={20} /> Nouvel agent
        </button>
        <button className="ds-btn" onClick={() => aller({ onglet: 'chantiers', creer: true })}>
          <Icon name="plus" size={20} /> Nouveau chantier
        </button>
      </div>
    </div>
  );
}
