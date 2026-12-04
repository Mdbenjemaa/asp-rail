/**
 * « Mon équipe d'annonce » sur l'accueil (annonce, côté ASP ou dans la chaîne) : l'équipe de chaque jour de la
 * semaine d'après la fiche importée par le chef. L'ASP de l'équipe ajoute un agent oublié ou retire un absent ; tout
 * est noté pour le chef.
 */
import { useEffect, useState } from 'react';
import type { Chantier } from '../asp/chantier';
import type { Resultat } from '../asp/rules';
import { EnvoyerCada, SuiviCada } from '../cada/Cada';
import { Icon } from '../components/parts';
import { Modal } from '../components/Sheets';
import { deIso, jeSuisAsp, MOTIFS, nbAnnonceurs, NOM_MOTIF, NOM_ROLE, presents, retires, titreDate, type MembreEquipe, type Motif, type MonEquipe } from './equipes';
import { ajouter, candidats, equipeDuMoment, retirer, useMonEquipe, type Candidat } from './monEquipe';

const jourCourt = (date: string) => {
  const d = deIso(date);
  return `${d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')} ${d.getDate()}`;
};
const telHref = (t: string) => `tel:${t.replace(/[^\d+]/g, '')}`;

export function MonEquipeAnnonce({ onToast, cada }: { onToast: (t: string) => void; cada?: { c: Chantier; r: Resultat } | null }) {
  const { equipes, erreur } = useMonEquipe();
  const [cadaOuverte, setCadaOuverte] = useState(false);
  const [choix, setChoix] = useState<string | null>(null);
  const [retrait, setRetrait] = useState<MembreEquipe | null>(null);
  const [ajout, setAjout] = useState(false);
  if (!equipes.length) return null;
  const defaut = equipeDuMoment(equipes) ?? equipes[0];
  const e = equipes.find((x) => x.id === choix) ?? defaut;
  const asp = jeSuisAsp(e);
  const lesAsp = presents(e).filter((m) => m.role === 'asp');
  const n = nbAnnonceurs(e);
  const partis = retires(e);

  return (
    <section className="eqa" id="mon-equipe-annonce" aria-label="Mon équipe d’annonce">
      <h2 className="ds-section-title">
        <span>Mon équipe d’annonce</span>
      </h2>
      {equipes.length > 1 && (
        <div className="ds-chips eqa-jours" role="radiogroup" aria-label="Jour">
          {equipes.map((x) => (
            <button key={x.id} role="radio" aria-checked={x.id === e.id} className="ds-chip" onClick={() => setChoix(x.id)}>
              {jourCourt(x.date)}
            </button>
          ))}
        </div>
      )}
      <div className="ds-card eqa-carte">
        <div className="eqa-tete">
          <span className="eq-activite">
            <small>Activité</small>
            {e.nom}
          </span>
          <small>
            {e.chantier} · {titreDate(e.date, e.nuit)}
            {e.rdv ? ` · RDV ${e.rdv}` : ''}
            {e.pk ? ` · PK ${e.pk}` : ''}
          </small>
          {e.consignes.length > 0 && <small className="eqa-consigne">{e.consignes.join(' · ')}</small>}
          <p className="eqa-compte" role="status">
            {lesAsp.length ? `${lesAsp.length > 1 ? `${lesAsp.length} ASP` : 'ASP'} · ` : 'Sans ASP · '}
            {n} annonceur{n > 1 ? 's' : ''} · toi : {e.mon_role === 'asp' ? 'ASP' : NOM_ROLE[e.mon_role].toLowerCase()}
          </p>
        </div>
        <ul className="eqa-membres" aria-label={`Équipe ${e.nom}`}>
          {presents(e).map((m) => (
            <li key={m.id} aria-label={`${NOM_ROLE[m.role]} ${m.nom}${m.moi ? ' (toi)' : ''}`}>
              <span className="eqa-nom">
                <b>
                  {m.nom}
                  {m.moi ? ' (toi)' : ''}
                </b>
                <small>
                  <span className={`eq-role ${m.role}`}>{NOM_ROLE[m.role]}</span>
                  {m.vl ? <span className="eqa-vl">VL</span> : null}
                  {[m.groupe && `Activité ${m.groupe}`, m.tel, m.source === 'ajout' ? `ajouté par ${m.ajoute_par ?? 'l’ASP'}` : '', m.code ? '' : 'pas encore de code d’accès'].filter(Boolean).join(' · ')}
                </small>
              </span>
              {m.tel && !m.moi && (
                <a className="ds-iconbtn" href={telHref(m.tel)} aria-label={`Appeler ${m.nom}`}>
                  <Icon name="phone" size={20} />
                </a>
              )}
              {asp && !m.moi && (
                <button className="ds-btn text eqa-retirer" onClick={() => setRetrait(m)} aria-label={`Retirer ${m.nom}`}>
                  Retirer
                </button>
              )}
            </li>
          ))}
        </ul>
        {partis.length > 0 && (
          <div className="eqa-partis">
            <h3>Retirés ({partis.length})</h3>
            <ul>
              {partis.map((m) => (
                <li key={m.id}>
                  <s>{m.nom}</s> · {m.retire_motif ? NOM_MOTIF[m.retire_motif] : 'retiré'}
                  {m.retire_commentaire ? ` : ${m.retire_commentaire}` : ''}
                  {m.retire_par ? ` · par ${m.retire_par}` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
        {asp && (
          <>
            <button className="ds-btn wide" onClick={() => setAjout(true)}>
              <Icon name="plus" size={20} /> Ajouter un agent
            </button>
            <p className="ds-hint">Pour un agent oublié ou un absent : chaque ajout ou retrait est noté pour ton chef.</p>
            <button className="ds-btn primary wide" onClick={() => setCadaOuverte(true)}>
              <Icon name="file" size={20} /> Fiche CADA à faire signer
            </button>
            <SuiviCada equipe={e.id} onToast={onToast} />
          </>
        )}
        {erreur && <p className="ds-hint">{erreur}</p>}
      </div>
      {retrait && <Retrait m={retrait} onClose={() => setRetrait(null)} onToast={onToast} />}
      {ajout && <Ajout e={e} onClose={() => setAjout(false)} onToast={onToast} />}
      {cadaOuverte && <EnvoyerCada equipe={e} chantier={cada?.c ?? null} resultat={cada?.r ?? null} onClose={() => setCadaOuverte(false)} onToast={onToast} />}
    </section>
  );
}

function Retrait({ m, onClose, onToast }: { m: MembreEquipe; onClose: () => void; onToast: (t: string) => void }) {
  const [motif, setMotif] = useState<Motif | null>(null);
  const [com, setCom] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const pret = !!motif && (motif !== 'autre' || !!com.trim());
  const valider = async () => {
    if (!motif) return;
    setBusy(true);
    const e = await retirer(m.id, motif, com.trim());
    setBusy(false);
    if (e) return setErr(e);
    onToast(`${m.nom} retiré de l’équipe (${NOM_MOTIF[motif].toLowerCase()}). Ton chef est prévenu.`);
    onClose();
  };
  return (
    <Modal title={`Retirer ${m.nom}`} onClose={onClose}>
      <p className="ds-hint">Pourquoi ? Le motif est noté pour ton chef.</p>
      <div className="ds-chips" role="radiogroup" aria-label="Motif">
        {MOTIFS.map(([v, l]) => (
          <button key={v} role="radio" aria-checked={motif === v} className="ds-chip" onClick={() => setMotif(v)}>
            {l}
          </button>
        ))}
      </div>
      <label className="eqa-label" htmlFor="eqa-com">
        {motif === 'autre' ? 'Précise le motif' : 'Commentaire (facultatif)'}
      </label>
      <textarea id="eqa-com" className="asp-input" rows={2} maxLength={300} value={com} onChange={(ev) => setCom(ev.target.value)} />
      {err && (
        <p className="ds-hint eqa-err" role="alert">
          {err}
        </p>
      )}
      <button className="ds-btn primary wide" disabled={!pret || busy} onClick={() => void valider()}>
        {busy ? 'Envoi…' : 'Retirer de l’équipe'}
      </button>
    </Modal>
  );
}

function Ajout({ e, onClose, onToast }: { e: MonEquipe; onClose: () => void; onToast: (t: string) => void }) {
  const [liste, setListe] = useState<Candidat[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    let fini = false;
    void candidats(e.id).then((r) => {
      if (fini) return;
      if ('erreur' in r) setErr(r.erreur);
      else setListe(r.agents);
    });
    return () => {
      fini = true;
    };
  }, [e.id]);
  const dejaLa = new Set(presents(e).map((m) => m.nom));
  const cherche = q.trim().toLowerCase();
  const visibles = (liste ?? []).filter((c) => !dejaLa.has(c.nom) && (!cherche || c.nom.toLowerCase().includes(cherche)));
  const prendre = async (c: Candidat) => {
    setBusy(c.id);
    setErr(null);
    const r = await ajouter(e.id, c.id);
    setBusy(null);
    if (r) return setErr(r);
    onToast(`${c.nom} ajouté à l’équipe ${e.nom}. Ton chef est prévenu.`);
    onClose();
  };
  return (
    <Modal title="Ajouter un agent" onClose={onClose}>
      <p className="ds-hint">
        {titreDate(e.date, e.nuit)} · {e.nom}. Ceux du planning ce jour-là sont en premier. Un agent déjà dans une autre équipe ne peut pas être pris.
      </p>
      <input className="asp-input" type="search" placeholder="Nom de l’agent" aria-label="Chercher un agent" value={q} onChange={(ev) => setQ(ev.target.value)} />
      {err && (
        <p className="ds-hint eqa-err" role="alert">
          {err}
        </p>
      )}
      {liste === null && !err ? (
        <p className="ds-hint">Chargement…</p>
      ) : (
        <ul className="eqa-candidats" aria-label="Agents">
          {visibles.map((c) => (
            <li key={c.id}>
              <button className="ds-row" disabled={!!c.equipe || busy !== null} onClick={() => void prendre(c)} aria-label={`${c.nom}${c.equipe ? ` : déjà dans l’équipe ${c.equipe}` : ''}`}>
                <span className="ds-row-txt">
                  <b>{c.nom}</b>
                  <small>
                    {c.equipe ? `Déjà dans l’équipe ${c.equipe}${c.asp ? ` · ASP ${c.asp}` : ''}` : c.planning ? `Au planning : ${c.planning}` : 'Pas au planning ce jour-là'}
                  </small>
                </span>
                {!c.equipe && <Icon name="plus" size={20} />}
              </button>
            </li>
          ))}
          {liste && !visibles.length && <li className="ds-hint">Personne ne correspond.</li>}
        </ul>
      )}
    </Modal>
  );
}
