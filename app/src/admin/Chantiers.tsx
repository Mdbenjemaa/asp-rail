/**
 * Onglet « Chantiers » : les chantiers partagés de l'entreprise (un code de 6 signes, une durée). Pour chacun :
 * qui l'a rejoint, en poste depuis quand, où ; le dernier appel du chef d'équipe (présents, sans réponse) ;
 * ce que chacun partage sur la carte ; l'historique. L'envoyer aux intervenants, l'arrêter, le supprimer.
 */
import { useState } from 'react';
import { Icon } from '../components/parts';
import { Modal } from '../components/Sheets';
import { ACTIVITE_LABEL } from '../partage/donnees';
import { NIVEAU_TEXTE } from '../partage/presence';
import { formatSession } from '../partage/session';
import { envoyerChantier, heure, jourHeure, quand, TEINTE_NIVEAU, telLien } from './commun';
import { Pastille } from './Pastille';
import { bilan, depuis, ouverte, presencesActuelles, SILENCE_MS, type DonneesAdmin, type SessionAdmin } from './donnees';
import { sb } from './client';
import { ExportChantier } from './Export';

const DUREES: [number, string][] = [
  [12, '12 heures'],
  [24, '1 jour'],
  [72, '3 jours'],
  [168, '7 jours'],
  [744, '31 jours'],
];

interface Props {
  entreprise: { id: string; nom: string };
  d: DonneesAdmin;
  now: number;
  onMsg: (m: string) => void;
  majSessions: (f: (s: SessionAdmin[]) => SessionAdmin[]) => void;
  recharger: () => void;
  fiche: string | null;
  setFiche: (id: string | null) => void;
  creer: boolean;
  setCreer: (v: boolean) => void;
}

export function Chantiers(p: Props) {
  const [filtre, setFiltre] = useState<'ouverts' | 'finis'>('ouverts');
  const { d, now } = p;
  const pres = presencesActuelles(d, now);
  const liste = d.sessions.filter((s) => (filtre === 'ouverts' ? ouverte(s, now) : !ouverte(s, now)));
  const ouvert = d.sessions.find((s) => s.id === p.fiche) ?? null;

  return (
    <div className="adm-page">
      <button className="ds-btn primary wide adm-ajouter" onClick={() => p.setCreer(true)}>
        <Icon name="plus" size={20} /> Nouveau chantier partagé
      </button>
      <div className="adm-filtres">
        <div className="ds-chips" role="radiogroup" aria-label="Chantiers affichés">
          {(
            [
              ['ouverts', 'Ouverts'],
              ['finis', 'Terminés'],
            ] as const
          ).map(([v, l]) => (
            <button key={v} role="radio" aria-checked={filtre === v} className="ds-chip" onClick={() => setFiltre(v)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {!liste.length ? (
        <p className="adm-vide">{filtre === 'ouverts' ? 'Aucun chantier partagé ouvert.' : 'Aucun chantier terminé.'}</p>
      ) : (
        <div className="ds-list" role="list" aria-label="Chantiers partagés">
          {liste.map((s) => {
            const qui = pres.filter((x) => x.session_id === s.id);
            const enPoste = qui.filter((x) => x.niveau === 'en-place').length;
            const ok = ouverte(s, now);
            return (
              <button key={s.id} role="listitem" className="ds-row" onClick={() => p.setFiche(s.id)}>
                <span className={`ds-row-ico ${ok ? 'navy' : ''}`}>
                  <Icon name="people" size={20} />
                </span>
                <span className="ds-row-txt">
                  <b>{s.nom}</b>
                  <small>
                    {formatSession(s.code)} ·{' '}
                    {ok ? (qui.length ? `${qui.length} sur place · ${enPoste} en poste` : 'personne encore') : s.coupe_le ? `arrêté ${depuis(s.coupe_le, now)}` : `fini ${depuis(s.expire_le, now)}`}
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
      <p className="ds-hint">
        Les agents qui rejoignent un chantier partagé (avec son code) y apparaissent avec leur état : mission ouverte, en poste, finie. Le chef d’équipe fait l’appel
        depuis son téléphone. Le chantier s’arrête seul à la fin de sa durée et il est effacé 7 jours après.
      </p>

      {p.creer && <NouveauChantier entreprise={p.entreprise} onClose={() => p.setCreer(false)} onMsg={p.onMsg} onCree={(s) => (p.majSessions((cur) => [s, ...cur]), p.recharger())} />}
      {ouvert && (
        <FicheChantier
          s={ouvert}
          d={d}
          now={now}
          entreprise={p.entreprise.nom}
          onClose={() => p.setFiche(null)}
          onMsg={p.onMsg}
          onMaj={(x) => p.majSessions((cur) => cur.map((y) => (y.id === x.id ? x : y)))}
          onSupprime={() => {
            p.majSessions((cur) => cur.filter((y) => y.id !== ouvert.id));
            p.setFiche(null);
          }}
        />
      )}
    </div>
  );
}

function NouveauChantier(p: { entreprise: { id: string }; onClose: () => void; onMsg: (m: string) => void; onCree: (s: SessionAdmin) => void }) {
  const [nom, setNom] = useState('');
  const [duree, setDuree] = useState(24);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [cree, setCree] = useState<SessionAdmin | null>(null);
  const creer = async () => {
    setBusy(true);
    setErr(null);
    const { data, error } = await sb().rpc('asp_creer_session', { p_nom: nom.trim(), p_duree_h: duree, p_entreprise: p.entreprise.id });
    setBusy(false);
    if (error) return setErr(error.message || 'Création impossible.');
    const s = data as SessionAdmin;
    setCree(s);
    p.onCree(s);
  };
  return (
    <Modal title={cree ? 'Chantier créé' : 'Nouveau chantier partagé'} onClose={p.onClose}>
      {cree ? (
        <div className="adm-form">
          <p>
            <b>{cree.nom}</b>, jusqu’au {quand(cree.expire_le)} :
          </p>
          <p className="adm-gros-code">{formatSession(cree.code)}</p>
          <p className="ds-hint">Envoie le code aux agents et au chef d’équipe : le lien leur fait rejoindre le chantier.</p>
          <button className="ds-btn primary wide" onClick={() => void envoyerChantier(cree, p.onMsg)}>
            <Icon name="share" size={20} /> Envoyer le code
          </button>
          <button className="ds-btn wide" onClick={p.onClose}>
            Terminé
          </button>
        </div>
      ) : (
        <form
          className="adm-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (nom.trim()) void creer();
          }}
        >
          <label className="adm-label" htmlFor="adm-chantier">
            Nom du chantier
          </label>
          <input id="adm-chantier" className="asp-input" placeholder="Ex. : Remplacement traverses, nuit du 27" maxLength={80} value={nom} onChange={(e) => setNom(e.target.value)} autoFocus />
          <span className="adm-label">Durée</span>
          <div className="ds-chips" role="radiogroup" aria-label="Durée du chantier partagé">
            {DUREES.map(([v, l]) => (
              <button type="button" key={v} role="radio" aria-checked={duree === v} className="ds-chip" onClick={() => setDuree(v)}>
                {l}
              </button>
            ))}
          </div>
          {err && (
            <p className="ds-hint error" role="alert">
              {err}
            </p>
          )}
          <button className="ds-btn primary wide" disabled={busy || !nom.trim()}>
            {busy ? 'Création…' : 'Créer le chantier partagé'}
          </button>
        </form>
      )}
    </Modal>
  );
}

function FicheChantier(p: {
  s: SessionAdmin;
  d: DonneesAdmin;
  now: number;
  entreprise: string;
  onClose: () => void;
  onMsg: (m: string) => void;
  onMaj: (s: SessionAdmin) => void;
  onSupprime: () => void;
}) {
  const { s, d, now } = p;
  const [toutJournal, setToutJournal] = useState(false);
  const ok = ouverte(s, now);
  const qui = presencesActuelles(d, now).filter((x) => x.session_id === s.id);
  const appel = d.appels.find((x) => x.session_id === s.id) ?? null;
  const b = appel ? bilan(appel, qui) : null;
  const appelOuvert = !!appel && Date.parse(appel.fin_le) > now;
  const partages = d.partages.filter((x) => x.session_id === s.id && now - Date.parse(x.maj) < 12 * 3600_000);
  const journal = d.journal.filter((j) => j.session_id === s.id);
  const ordre = ['en-place', 'attente', 'aucune', 'fini'];

  const arreter = async () => {
    const coupe_le = new Date().toISOString();
    const { error } = await sb().from('asp_sessions').update({ coupe_le }).eq('id', s.id);
    if (error) return p.onMsg('Arrêt impossible.');
    p.onMaj({ ...s, coupe_le });
    p.onMsg(`Chantier « ${s.nom} » arrêté : il disparaît des téléphones à leur prochaine mise à jour (30 s).`);
  };
  const supprimer = async () => {
    if (!window.confirm(`Supprimer le chantier partagé « ${s.nom} », ses présences et son historique ?`)) return;
    const { error } = await sb().from('asp_sessions').delete().eq('id', s.id);
    if (error) return p.onMsg('Suppression impossible.');
    p.onMsg(`Chantier « ${s.nom} » supprimé.`);
    p.onSupprime();
  };

  return (
    <Modal title={s.nom} onClose={p.onClose}>
      <div className="adm-fiche">
        <section className="adm-bloc" aria-label="Code du chantier">
          <div className="adm-code-ligne">
            <code className="adm-gros-code">{formatSession(s.code)}</code>
            {ok && (
              <button className="ds-btn primary" onClick={() => void envoyerChantier(s, p.onMsg)}>
                <Icon name="share" size={18} /> Envoyer
              </button>
            )}
          </div>
          <small>{s.coupe_le ? `Arrêté le ${quand(s.coupe_le)}` : ok ? `Jusqu’au ${quand(s.expire_le)}` : `Fini depuis le ${quand(s.expire_le)}`}</small>
        </section>

        {appel && b && (
          <section className={`adm-appel ${appelOuvert && b.manquants.length ? 'urgent' : ''}`} aria-label="Dernier appel">
            <b>
              {appelOuvert ? 'Appel en cours' : 'Dernier appel'} ({heure(appel.lance_le)}, par {appel.par_nom || 'le chef d’équipe'}) : {b.presents} présent{b.presents > 1 ? 's' : ''}
            </b>
            {b.manquants.length ? <span>Sans réponse : {b.manquants.map((m) => m.nom || 'sans nom').join(', ')}</span> : <span>Tout le monde a répondu.</span>}
          </section>
        )}

        <h3 className="adm-sous-titre">
          Sur place ({qui.length}) · {qui.filter((x) => x.niveau === 'en-place').length} en poste
        </h3>
        {!qui.length ? (
          <p className="adm-vide">{ok ? 'Personne n’a encore rejoint ce chantier avec l’appli.' : 'Chantier terminé.'}</p>
        ) : (
          <ul className="adm-presences" aria-label={`Agents sur ${s.nom}`}>
            {[...qui]
              .sort((a, b2) => ordre.indexOf(a.niveau) - ordre.indexOf(b2.niveau) || a.nom.localeCompare(b2.nom))
              .map((x) => {
                const muet = (x.niveau === 'en-place' || x.niveau === 'attente') && now - Date.parse(x.maj) > SILENCE_MS;
                return (
                  <li key={x.id}>
                    <div>
                      <b>
                        {x.nom || 'Sans nom'}
                        {x.entreprise && x.entreprise !== p.entreprise ? ` (${x.entreprise})` : ''}
                      </b>
                      <Pastille t={TEINTE_NIVEAU[x.niveau]}>
                        {x.niveau === 'en-place' && x.en_poste_depuis ? `En poste depuis ${heure(x.en_poste_depuis)}` : x.niveau === 'aucune' ? `Arrivé à ${heure(x.rejoint_le)}` : NIVEAU_TEXTE[x.niveau]}
                      </Pastille>
                      {x.titre && (
                        <small>
                          {x.activite ? `${ACTIVITE_LABEL[x.activite]} · ` : ''}
                          {x.titre}
                          {x.etat && x.niveau !== 'aucune' ? ` · ${x.etat}` : ''}
                        </small>
                      )}
                      {x.details[0] && <small>{x.details.slice(0, 2).join(' · ')}</small>}
                      <small className={muet ? 'adm-muet' : ''}>{muet ? `Pas de nouvelles depuis ${depuis(x.maj, now).replace('il y a ', '')}` : `Vu ${depuis(x.maj, now)}`}</small>
                    </div>
                    {x.tel && (
                      <a className="ds-btn primary adm-appeler" href={telLien(x.tel)} aria-label={`Appeler ${x.nom || 'l’agent'}`}>
                        <Icon name="phone" size={18} />
                      </a>
                    )}
                  </li>
                );
              })}
          </ul>
        )}

        {partages.length > 0 && (
          <>
            <h3 className="adm-sous-titre">Partagé sur la carte</h3>
            <ul className="adm-lignes">
              {partages.map((x) => (
                <li key={x.id}>
                  <span>
                    {ACTIVITE_LABEL[x.activite as keyof typeof ACTIVITE_LABEL] ?? x.activite} · {x.nom || 'Sans nom'}
                    {x.donnees?.etat ? ` · ${x.donnees.etat}` : ''}
                  </span>
                  <small>{depuis(x.maj, now)}</small>
                </li>
              ))}
            </ul>
          </>
        )}

        <h3 className="adm-sous-titre">Historique</h3>
        {!journal.length ? (
          <p className="adm-vide">Rien pour le moment.</p>
        ) : (
          <>
            <ol className="adm-journal">
              {(toutJournal ? journal : journal.slice(0, 10)).map((j) => (
                <li key={j.id}>
                  <time>{jourHeure(j.t, now)}</time>
                  <span>
                    <b>{j.nom || 'Sans nom'}</b> · {j.etat}
                  </span>
                </li>
              ))}
            </ol>
            {journal.length > 10 && (
              <button className="ds-btn text" onClick={() => setToutJournal(!toutJournal)}>
                {toutJournal ? 'Moins' : `Tout voir (${journal.length})`}
              </button>
            )}
          </>
        )}

        <h3 className="adm-sous-titre">Gérer le chantier</h3>
        <div className="adm-actions">
          <ExportChantier s={s} codes={d.codes} onMsg={p.onMsg} />
          {ok && (
            <button className="ds-btn" onClick={() => void arreter()}>
              Arrêter le chantier
            </button>
          )}
          <button className="ds-btn danger-tonal" onClick={() => void supprimer()}>
            Supprimer
          </button>
        </div>
      </div>
    </Modal>
  );
}
