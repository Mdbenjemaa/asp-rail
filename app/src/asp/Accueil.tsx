/**
 * Accueil. À chaque ouverture, l'accueil général : bonjour, le choix de la mission du jour (annonce, agent PN,
 * AP LAM / S9, RSO), chacune avec ce qui est en cours (un toucher sur la ligne du jour ouvre directement sa fiche),
 * puis mon planning ETF. Une fois la mission choisie, son accueil : pour l'annonce, « Mon chantier du jour »
 * (délai, distances, PK d'annonce) avec une seule action en couleur, des raccourcis, et les autres chantiers.
 */
import { useLayoutEffect, useMemo, useState } from 'react';
import { useEntreprise, useLogo, useModules } from '../access/entreprise';
import { loadAccess } from '../access/gate';
import { Icon } from '../components/parts';
import { PREVIEW } from '../lib/env';
import { fmtLine } from '../lib/format';
import { calculChantier, titreChantier, zoneTexte } from './chantier';
import type { Ctx, Vue } from './contexte';
import { chantierDuJour, jourTexte, today } from './etat';
import { ListeChantiers } from './Fiche';
import { fermerMission, missionAOuvrir, ouvrirMission, useActivite, useMissionOuverte, type Activite } from './activite';
import { missionLamDuJour, useMissionsLam } from '../lam/mission';
import { missionDuJour, useMissions } from '../pn/mission';
import { arfsEnCours, missionRsoDuJour, prochaine, titreMissionRso, useMissionsRso } from '../rso/mission';
import { AccueilRso } from '../rso/AccueilRso';
import { donneesChantier, donneesLam, donneesPn } from '../partage/donnees';
import { usePositionDirecte } from './direct';
import { AccueilLam } from '../lam/AccueilLam';
import { AccueilPn } from '../pn/AccueilPn';
import { CartePlanning, type ActivitePlanning } from '../planning/Planning';
import { Annonce, Bascule, Etat } from './kit';
import { CaseCalcul, CaseMemo, CaseOu, CaseQuiz, QuestionDuJour } from './Widgets';
import { LigneDocuments } from '../documents/Ecrans';
import { enregistrer, useActif, useChantiers } from './store';
import { InterventionRapide } from './Deroule';
import { PanneauPartage } from '../partage/Panneau';
import { AccueilChaine } from '../chaine/AccueilChaine';
import { choisirCote, useCote } from '../chaine/cote';
import { useMaillonsLies } from '../chaine/lien';
import { etatPoste, posteDuJour, titrePoste, usePostes } from '../chaine/poste';
import { useSession } from '../partage/session';
import { RappelCloture } from '../archive/Cloture';
import { estDemo } from '../access/gate';
import { BandeauDemo } from '../demo/Bandeau';
import { RecupererMissions } from '../sauvegarde/Recuperer';
import { MonMateriel, RappelMateriel } from '../materiel/MonMateriel';
import { MonEquipeAnnonce } from '../equipes/MonEquipe';
import { CadaAccueil, RappelCada } from '../cada/Cada';
import { GuideAccueil } from './GuideAccueil';

interface AccueilProps {
  ctx: Ctx;
  /** Un écran est ouvert par-dessus : le GPS de l'accueil s'arrête. */
  couvert: boolean;
  onNew: () => void;
  onMenu: () => void;
  onWhere: () => void;
  onTab: (t: 'calcul' | 'reviser' | 'documents') => void;
  onNewMission: () => void;
  onNewMissionLam: () => void;
  onNewMissionRso: () => void;
}

/** Les quatre missions, telles qu'on les choisit sur l'accueil général. */
const MISSIONS: { a: Activite; titre: string; sous: string; icon: 'vest' | 'tracks' | 'train' | 'people' }[] = [
  { a: 'asp', titre: 'Annonce', sous: 'ASP · TES M', icon: 'vest' },
  { a: 'pn', titre: 'Agent PN', sous: 'Passage à niveau · TES F', icon: 'tracks' },
  { a: 'lam', titre: 'AP LAM / S9', sous: 'LAM · protection S9', icon: 'train' },
  { a: 'rso', titre: 'RSO', sous: 'Sécurité opérationnelle · ARF', icon: 'people' },
];
const NOM_MISSION: Record<Activite, string> = { asp: 'Annonce', pn: 'Agent PN', lam: 'AP LAM / S9', rso: 'RSO' };

function Bonjour(p: { titre?: string; sous?: string; onMenu: () => void; onRetour?: () => void }) {
  const [maintenant] = useState(() => new Date());
  const heure = maintenant.getHours();
  const prenom = (loadAccess()?.nom ?? '').split(/\s+/)[0];
  const date = maintenant.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const jour = date.charAt(0).toUpperCase() + date.slice(1);
  return (
    <header className="ds-page-head">
      {p.onRetour && (
        <button className="ds-iconbtn ac-retour" onClick={p.onRetour} aria-label="Revenir à l’accueil (changer de mission)">
          <Icon name="back" size={22} />
        </button>
      )}
      <div>
        <h1>{p.titre ?? `${heure >= 18 || heure < 5 ? 'Bonsoir' : 'Bonjour'}${prenom ? ` ${prenom}` : ''}`}</h1>
        <p>{p.sous ? `${p.sous} · ${jour.toLowerCase()}` : jour}</p>
      </div>
      <button className="ds-iconbtn" onClick={p.onMenu} aria-label="Réglages : affichage, installer, à propos">
        <Icon name="dots" size={22} />
      </button>
    </header>
  );
}

/** Nom et logo de l'entreprise du code d'accès, sous le bonjour de l'accueil général. */
function BandeauEntreprise() {
  const e = useEntreprise();
  const logo = useLogo();
  if (!e) return null;
  return (
    <div className="ac-entreprise" aria-label={`Entreprise : ${e.nom}`}>
      {logo && <img src={logo} alt="" />}
      <span>{e.nom}</span>
    </div>
  );
}

export function Accueil(p: AccueilProps) {
  return useMissionOuverte() ? <AccueilMission {...p} /> : <AccueilGeneral {...p} />;
}

/** À l'ouverture de l'appli, une seule fois : la mission à ouvrir d'office, ou null (accueil général). */
let ouvertureDecidee = false;

type EnCours = { titre: string; etat: string; niveau: string; vue: Vue; date: string; maj: number };

/** Ce qui est en cours pour chaque mission, en une ligne : le chantier ou la mission du jour et son état. */
function useEnCours(): Record<Activite, EnCours | null> {
  const list = useChantiers();
  const actif = useActif();
  const missions = useMissions();
  const lams = useMissionsLam();
  const rsos = useMissionsRso();
  const postes = usePostes();
  const cote = useCote();
  return useMemo(() => {
    const r = missionRsoDuJour(rsos);
    const poste = cote === 'chaine' ? posteDuJour(postes) : null;
    const c = chantierDuJour(list, actif);
    const m = missionDuJour(missions);
    const l = missionLamDuJour(lams);
    const d = c ? donneesChantier(c, calculChantier(c), null) : null;
    const dp = m ? donneesPn(m, null) : null;
    const dl = l ? donneesLam(l, null) : null;
    return {
      asp: poste
        ? { titre: `Mon poste · ${titrePoste(poste)}`, etat: etatPoste(poste).texte, niveau: etatPoste(poste).niveau, vue: { k: 'poste', id: poste.id }, date: poste.date, maj: poste.updated }
        : d && c
          ? { titre: `${c.date === today() ? 'Aujourd’hui' : jourTexte(c.date)} · ${d.titre}`, etat: d.etat, niveau: d.niveau, vue: { k: 'fiche', id: c.id }, date: c.date, maj: c.updated }
          : null,
      pn: dp && m ? { titre: dp.titre, etat: dp.etat, niveau: dp.niveau, vue: { k: 'pn-mission', id: m.id }, date: m.date, maj: m.updated } : null,
      lam: dl && l ? { titre: dl.titre, etat: dl.etat, niveau: dl.niveau, vue: { k: 'lam-mission', id: l.id }, date: l.date, maj: l.updated } : null,
      rso: r
        ? {
            titre: titreMissionRso(r),
            etat: r.fin ? 'Mission finie' : r.debut ? (arfsEnCours(r).length ? `${arfsEnCours(r).length} ARF en cours` : prochaine(r).titre) : 'Pas encore commencée',
            niveau: r.fin ? 'fini' : r.debut ? 'en-place' : 'attente',
            vue: { k: 'rso-mission', id: r.id },
            date: r.date,
            maj: r.updated,
          }
        : null,
    };
  }, [list, actif, missions, lams, rsos, postes, cote]);
}

/** Accueil général : bonjour, le choix de la mission, puis mon planning. */
function AccueilGeneral(p: AccueilProps) {
  const derniere = useActivite();
  const enCours = useEnCours();
  const modules = useModules();
  // Avant le premier affichage : une seule mission en cours aujourd'hui, on y va directement.
  useLayoutEffect(() => {
    if (ouvertureDecidee) return;
    ouvertureDecidee = true;
    const a = missionAOuvrir(enCours, today(), Date.now());
    if (a) ouvrirMission(a);
  }, [enCours]);
  // « Préparer » depuis le planning : la bonne mission, puis la création préremplie.
  const preparer = (a: ActivitePlanning) => {
    ouvrirMission(a);
    if (a === 'asp') p.onNew();
    else if (a === 'pn') p.onNewMission();
    else if (a === 'rso') p.onNewMissionRso();
    else p.onNewMissionLam();
  };
  return (
    <main className="ds-page" aria-label="Accueil">
      <Bonjour onMenu={p.onMenu} />
      {estDemo() ? <BandeauDemo /> : <RecupererMissions onToast={p.ctx.onToast} />}
      <BandeauEntreprise />
      <RappelCloture ctx={p.ctx} />
      <GuideAccueil />
      <h2 className="ds-section-title">Choisis ta mission</h2>
      <p className="ac-mission-hint">Ouvre ton espace du jour. Tu peux changer de mission à tout moment depuis l’accueil.</p>
      <div className="ac-missions">
        {MISSIONS.map((m) => {
          const e = enCours[m.a];
          return (
            <div key={m.a} className={`ac-mission ${m.a} ${e?.niveau ?? ''}`}>
              <button className="ac-mission-main" onClick={() => ouvrirMission(m.a)} aria-label={`${m.titre} : ${m.sous}`}>
                <span className="ac-ico">
                  <Icon name={m.icon} size={28} />
                </span>
                <span className="ac-texte">
                  <b>
                    {m.titre}
                    {m.a === derniere && <span className="ac-derniere">Dernière</span>}
                  </b>
                  <small>{m.sous}</small>
                </span>
                <Icon name="right" size={22} />
              </button>
              {e ? (
                // La ligne du jour ouvre directement sa fiche (chantier, mission ou poste).
                <button
                  className="ac-encours"
                  onClick={() => {
                    ouvrirMission(m.a);
                    p.ctx.open(e.vue);
                  }}
                  aria-label={`Ouvrir : ${e.titre}`}
                >
                  <span>
                    <span>{e.titre}</span>
                    <em>{e.etat}</em>
                  </span>
                  <Icon name="right" size={18} />
                </button>
              ) : (
                <span className="ac-encours vide">Rien de prévu aujourd’hui</span>
              )}
            </div>
          );
        })}
      </div>
      {modules.planning && <CartePlanning ctx={p.ctx} activite={derniere} onPreparer={preparer} />}
      <LigneDocuments onOuvrir={() => p.onTab('documents')} />
      <p className="ds-foot">Aide à la préparation, jamais une référence de sécurité : le carnet CADA, l’AAn, les dépêches et les consignes locales priment.</p>
    </main>
  );
}

/** Accueil de la mission choisie. */
function AccueilMission(p: AccueilProps) {
  const activite = useActivite();
  const sessionPartage = useSession();
  const list = useChantiers();
  const direct = usePositionDirecte(!p.couvert && !PREVIEW);
  const actif = useActif();
  const c = chantierDuJour(list, actif);
  const r = useMemo(() => (c ? calculChantier(c) : null), [c]);
  // Le jour du chantier, le moment à noter (« Début de mission », puis « Fin de mission ») est la seule action en couleur.
  const surPlace = !!c && (c.date === today() || Object.keys(c.deroule.jalons).length > 0);
  const autres = list.filter((x) => x.id !== c?.id);
  const cote = useCote();
  const chaine = activite === 'asp' && cote === 'chaine';
  const lies = useMaillonsLies();
  const modules = useModules();
  return (
    <main className="ds-page" aria-label={`Accueil : ${NOM_MISSION[activite]}`}>
      <Bonjour titre={NOM_MISSION[activite]} sous={MISSIONS.find((m) => m.a === activite)!.sous} onMenu={p.onMenu} onRetour={fermerMission} />
      <RappelCloture ctx={p.ctx} types={activite === 'asp' ? ['asp', 'chaine'] : [activite]} />
      <RappelMateriel metier={chaine ? 'chaine' : activite} />
      <RappelCada onToast={p.ctx.onToast} />
      {activite === 'asp' && (
        <div className="ch-cote">
          <Bascule
            label="Dans l’annonce, je suis"
            value={cote}
            options={[
              ['asp', 'ASP', 'vest'],
              ['chaine', 'Dans la chaîne', 'flag'],
            ]}
            onChange={choisirCote}
          />
          <small>{chaine ? 'Annonceur, répétiteur ou sentinelle : mon poste' : 'Je prépare le chantier et le dispositif'}</small>
        </div>
      )}
      {activite === 'asp' && <MonEquipeAnnonce onToast={p.ctx.onToast} cada={c && r ? { c, r } : null} />}
      {activite === 'asp' && !chaine && <CadaAccueil onToast={p.ctx.onToast} cada={c && r ? { c, r } : null} />}
      {sessionPartage && activite !== 'rso' && (
        <section className="ds-card pt-carte" aria-label="Chantier partagé">
          <PanneauPartage ctx={p.ctx} activite={chaine ? 'chaine' : activite} onVoir={p.ctx.onVoirPoint} />
        </section>
      )}

      {chaine ? (
        <AccueilChaine ctx={p.ctx} direct={direct} onWhere={p.onWhere} />
      ) : activite === 'pn' ? (
        <AccueilPn ctx={p.ctx} direct={direct} onNew={p.onNewMission} onWhere={p.onWhere} />
      ) : activite === 'lam' ? (
        <AccueilLam ctx={p.ctx} direct={direct} onNew={p.onNewMissionLam} onWhere={p.onWhere} />
      ) : activite === 'rso' ? (
        <AccueilRso ctx={p.ctx} direct={direct} onNew={p.onNewMissionRso} onWhere={p.onWhere} />
      ) : (
        <>
        {c && r ? (
          <section className="ds-hero" aria-label="Mon chantier">
            <div className="ds-hero-top">
              <span className="ds-tag">
                {c.date === today() ? 'Chantier du jour' : jourTexte(c.date)} · {c.horaire === 'nuit' ? 'nuit' : 'jour'}
              </span>
              <Etat c={c} r={r} onClick={() => p.ctx.open({ k: 'fiche', id: c.id })} />
            </div>
            <h2>{titreChantier(c)}</h2>
            <div className="ds-hero-sub">{c.ligne ? `Ligne ${fmtLine(c.ligne)} · ${zoneTexte(c)}` : zoneTexte(c)}</div>
            <Annonce
              r={r}
              onGo={c.ligne ? (pk) => p.ctx.onGoPk(c.ligne!, pk) : undefined}
              manquePk={c.pkDebut === null}
              choisir={c.cloture ? undefined : { c, set: (paChoisis) => enregistrer({ ...c, paChoisis }) }}
            />
            {surPlace && (
              <InterventionRapide
                c={c}
                r={r}
                changer={(deroule, fin) => {
                  enregistrer({ ...c, deroule });
                  if (fin) p.ctx.open({ k: 'fiche', id: c.id, ouvrir: 'fin' });
                }}
                onCompteRendu={() => p.ctx.open({ k: 'fiche', id: c.id, ouvrir: 'compte-rendu' })}
              />
            )}
            {lies.size > 0 && (
              <p className="ch-lies">
                <Icon name="people" size={18} />
                {[...lies.entries()].map(([code, x]) => `${code} ${x.nom || ''} : ${x.donnees.etat.toLowerCase()}`).join(' · ')}
              </p>
            )}
            <div className="ds-hero-actions">
              <button className={`ds-btn ${surPlace ? '' : 'primary'}`} onClick={() => p.ctx.open({ k: 'fiche', id: c.id })}>
                Ouvrir la fiche
              </button>
              <button className="ds-btn" onClick={() => p.ctx.onShowMap(c)} disabled={!c.ligne || c.pkDebut === null} aria-label="Voir sur la carte">
                <Icon name="map" size={20} />
                Carte
              </button>
            </div>
          </section>
        ) : (
          <section className="ds-card ds-empty" aria-label="Premier chantier">
            <div className="ds-empty-art">
              <Icon name="vest" size={48} />
            </div>
            <h2>Prépare ton chantier</h2>
            <p>Réponds à quelques questions : l’appli calcule le délai, la distance d’annonce et les PK où placer tes annonceurs.</p>
            <button className="ds-btn primary big wide" onClick={p.onNew}>
              <Icon name="plus" size={22} />
              Nouveau chantier
            </button>
          </section>
        )}
        {c && (
          <button className="ds-btn wide ds-new" onClick={p.onNew}>
            <Icon name="plus" size={20} />
            Nouveau chantier
          </button>
        )}

        <h2 className="ds-section-title">En direct</h2>
        <div className="ds-grid">
          <CaseOu etat={direct.etat} pos={direct.pos} onClick={p.onWhere} />
          <CaseCalcul pos={direct.etat === 'ok' ? direct.pos : null} onClick={() => p.onTab('calcul')} />
          {modules.memo && <CaseMemo onClick={() => p.ctx.open({ k: 'memo' })} />}
          {modules.quiz && <CaseQuiz onClick={() => p.ctx.open({ k: 'quiz' })} />}
        </div>
        {modules.quiz && <QuestionDuJour onQuiz={() => p.ctx.open({ k: 'quiz' })} />}

        {autres.length > 0 && (
          <>
            <h2 className="ds-section-title">
              <span>Mes chantiers</span>
              {autres.length > 3 && (
                <button className="ds-btn text" onClick={() => p.ctx.open({ k: 'chantiers' })}>
                  Voir tout ({list.length})
                </button>
              )}
            </h2>
            <ListeChantiers list={autres.slice(0, 3)} ctx={p.ctx} />
          </>
        )}
        <p className="ds-foot">
          Aide à la préparation, jamais une référence de sécurité : le carnet CADA, l’AAn et les consignes locales priment. Les chantiers restent sur ce
          téléphone.
        </p>
        </>
      )}
      <MonMateriel metier={chaine ? 'chaine' : activite} onToast={p.ctx.onToast} />
      <LigneDocuments onOuvrir={() => p.onTab('documents')} />
    </main>
  );
}
